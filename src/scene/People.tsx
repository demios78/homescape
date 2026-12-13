import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { play } from '@/audio/engine'
import { stepAt } from '@/audio/floor'
import { passDoors } from './doorTraffic'
import { useHa } from '@/ha/store'
import { besideDoor, frontDoor, roomAt } from '@/model/geometry'
import { activeLevel, FLOOR_H, useLayout } from '@/model/layoutStore'
import { sinkDone, useSinkUse, useWaterRunning, WASH_TIME } from './kit/water'
import { bathSpots, changeSpot, closetSpot, dressingSpot, faucetSpots, hotTubSpots, planPeople, poolSpots, readSeat, routeAcross, routineSpot, stairMiddle, stairRise, swimChangeSpot, tourBed, type Activity, type Bath, type Climb, type PeoplePlan, type PoolSpots, type Pose, type Spot, type WayPoint } from '@/model/people'
import type { Level } from '@/model/types'
import * as THREE from 'three'
import { isRevealing, isWoman, MODEST_OUTFIT, type PersonOutfit, useView, WOMAN_OUTFITS } from './camera'
import { markShadows } from './frame'
import { Human } from './Human'
import { animateHuman, type HumanRefs } from './humanAnim'
import { GOWN_LOOK, LOOKS, SUIT_LOOK } from './humanModel'
import { useAmbient } from './kit/effects'
import { isPoolTime, isRoutine, useTour, type PoolTime } from './tour'
import { currentWeather } from '@/ha/weather'
import type { Outfit } from './baseOutfits'

/*
 * People in the home (logic in model/people.ts): one person per spot of the plan; when the spot changes they walk through
 * the doors and, on arrival, sit, lie down or stand. In view mode and when enabled (useView.people). Four person slots are
 * always drawn; visibility and position are set every frame through refs (no React state). Clicks pass through.
 * Motion: they speed up when walking and slow down in bends and on arrival, the body turns smoothly toward the heading
 * (stepping when turning in place); they stop in front of the seat, turn around and sit down, and stand up first when
 * leaving; once settled they do their activity (humanAnim.ts), look around and blink. At the ambient rate when idle
 * (24 fps; none in light mode), every frame while walking.
 */

const MAX = 4
/** Walking speed (m/s), acceleration (m/s²), step cycle (m; two steps) */
const SPEED = 1.25
const ACCEL = 3
const STRIDE = 1.3
/** Body turn rate (rad/s) and sit down or stand up time (s) */
const TURN = 6
const SIT_TIME = 0.9
/**
 * Floors: each person is on a level of their own. A target on another level is reached by the stairs (model/people.ts >
 * routeAcross). Off the viewed floor (not drawn) they walk FAST times quicker, so they reach the stairs soon; on the stairs
 * and on the viewed floor at the normal pace. On the steps: horizontal speed (m/s) and the step cycle (two treads, m).
 */
const FAST = 4
const STAIR_SPEED = 0.6
const STAIR_STRIDE = 0.46
const NO_LEVELS: Level[] = []

interface Walker {
  x: number
  z: number
  /** Heading of the body (turns smoothly) */
  heading: number
  path: WayPoint[]
  /** The level they are on (while on the stairs: the stairs' lower level) */
  levelId: string
  /** On the stairs (height from the stairs: model/people.ts > stairRise) */
  climb: Climb | null
  target: Spot
  /** Where the person stops before sitting or lying down (in front of the seat, beside the bed) and the seat itself */
  app: { x: number; z: number }
  seat: { x: number; z: number; y: number; lean: number } | null
  from: { x: number; z: number } | null
  stride: number
  speed: number
  walk: number
  sit: number
  lie: number
  act: number
  /** When the activity started (seconds, clock) */
  actSince: number
  activity: Activity
  look: { yaw: number; pitch: number; tYaw: number; tPitch: number; next: number }
  blink: { next: number; until: number }
  seed: number
  /** Index of the last step (footstep sound: one per half of the walk cycle) */
  foot: number
  /** Sitting on the edge of the bed to lying in it: progress, and where she sat */
  swing?: { k: number; x: number; z: number; y: number; heading: number }
}

/** Test and debug (window.__homescape.people()): the last plan and each person's position, pose and activity. */
export const peopleDebug: {
  plan: PeoplePlan | null
  routine: { stage: Stage | null; bath?: Bath['kind'] | null; outfit: string; chosen?: boolean; towel?: boolean } | null
  persons: {
    x: number
    z: number
    pose: Pose
    walking: boolean
    roomId: string | null
    activity: Activity
    heading: number
    act: number
    /** Their household slot (0-3) */
    slot: number
    /** Their level, height of their feet above the viewed floor (m), on the stairs, drawn (on or seen from the viewed floor), walking fast off it */
    levelId: string
    y: number
    climbing: boolean
    visible: boolean
    fast: boolean
    /** Off the viewed floor on the way to the stairs: the middle of the stairs they will appear on (y above the viewed floor) */
    stairs: { x: number; y: number; z: number } | null
    /** On the stairs: the level they are heading for, and how far along the steps (0 to 1) */
    stairsTo: string | null
    stairsDone: number
  }[]
} = { plan: null, routine: null, persons: [] }

const same = (a: Spot | undefined, b: Spot) => Boolean(a) && Math.abs(a!.x - b.x) < 0.01 && Math.abs(a!.z - b.z) < 0.01 && a!.pose === b.pose

/** Outside of the front door (45 cm outside the wall; may be a porch or garden): people arriving later enter here. */
function entrance(level: Level) {
  const f = frontDoor(level.items, level.rooms)
  return f ? besideDoor(f.door, -f.side, 0.45) : null
}

/** Point to stop at before reaching the spot: 42 cm in front of the seat (the person turns their back to it), the near side of the bed. */
function approach(s: Spot, from: { x: number; z: number }) {
  if (s.pose === 'sit') return { x: s.x + Math.sin(s.rot) * 0.42, z: s.z + Math.cos(s.rot) * 0.42 }
  if (s.pose === 'lie') {
    const ax = Math.cos(s.rot)
    const az = -Math.sin(s.rot)
    const side = (from.x - s.x) * ax + (from.z - s.z) * az >= 0 ? 1 : -1
    return { x: s.x + ax * 0.75 * side, z: s.z + az * 0.75 * side }
  }
  return { x: s.x, z: s.z }
}

/**
 * A person's route to a spot on the viewed level, by the stairs when they are on another. Someone on the stairs climbs on
 * to the end they are heading for first.
 */
function pathTo(levels: Level[], level: Level, w: Walker, from: { x: number; z: number }, s: Spot): WayPoint[] {
  if (w.climb) {
    const k = w.path.findIndex((p) => p.at && !p.at.climb)
    if (k >= 0) return [...w.path.slice(0, k + 1), ...routeAcross(levels, w.path[k].at!.level, w.path[k], level.id, s)]
  }
  return routeAcross(levels, w.levelId, from, level.id, s)
}
/** Sends someone to a spot on a level (from where they stand up when sitting or lying), or along `path` (empty: right where they are) */
function walkTo(w: Walker, levels: Level[], level: Level, s: Spot, path?: { x: number; z: number }[]) {
  const from = w.from && (w.sit > 0 || w.lie > 0) ? w.from : { x: w.x, z: w.z }
  w.target = s
  w.app = path && !path.length ? { x: w.x, z: w.z } : approach(s, from)
  w.path = path ?? pathTo(levels, level, w, from, { ...s, ...w.app })
}
/** Where people arriving later come in: this level's front door, else the nearest floor's to the ground (they take the stairs) */
function arrival(levels: Level[], level: Level) {
  const here = entrance(level)
  if (here) return { ...here, levelId: level.id }
  const others = levels.filter((l) => l.id !== level.id).sort((a, b) => Math.abs(a.elevation ?? 0) - Math.abs(b.elevation ?? 0))
  for (const l of others) {
    const e = entrance(l)
    if (e) return { ...e, levelId: l.id }
  }
  return null
}

/** Seconds to swing the legs up and lie back from sitting on the edge of the bed */
const SWING_TIME = 1.9

/** Shortest angle difference from a to b */
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const approachTo = (v: number, to: number, step: number) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step)
const ease = (x: number) => x * x * (3 - 2 * x)
/** Repeatable per person random number */
const rnd = (seed: number, n: number) => {
  const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function newWalker(s: Spot, start: { x: number; z: number }, seated: boolean, i: number, levelId: string): Walker {
  const app = approach(s, start)
  const w: Walker = {
    x: start.x,
    z: start.z,
    heading: s.rot,
    path: [],
    levelId,
    climb: null,
    target: s,
    app,
    seat: null,
    from: null,
    stride: 0,
    speed: 0,
    walk: 0,
    sit: 0,
    lie: 0,
    act: 0,
    actSince: 0,
    activity: s.activity ?? 'idle',
    look: { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, next: 0 },
    blink: { next: 1 + i, until: 0 },
    seed: i * 1.7 + 0.3,
    foot: 0,
  }
  // On first load everyone is already in place and at their activity
  if (seated) {
    w.x = s.x
    w.z = s.z
    w.act = 1
    if (s.pose !== 'stand') {
      w.seat = { x: s.x, z: s.z, y: s.y, lean: s.lean ?? 0 }
      w.from = app
      if (s.pose === 'sit') w.sit = 1
      else w.lie = 1
    }
  }
  return w
}

/** One person's motion for this frame; true while moving or transitioning. `fast`: walking speed factor (off the viewed floor). */
function step(w: Walker, dt: number, t: number, fast = 1): boolean {
  const T = w.target
  // sitting on the edge of a bed and told to lie in it: the legs swing up and she lies back where she sits, without standing
  if (T.pose === 'lie' && !w.path.length && w.seat && (w.swing || (w.sit > 0.99 && Math.hypot(w.seat.x - T.x, w.seat.z - T.z) < 1.2))) {
    const s = (w.swing ??= { k: 0, x: w.x, z: w.z, y: w.seat.y, heading: w.heading })
    s.k = Math.min(1, s.k + dt / SWING_TIME)
    const e = ease(s.k)
    w.lie = e
    w.sit = 1 - e
    w.x = s.x + (T.x - s.x) * e
    w.z = s.z + (T.z - s.z) * e
    w.heading = s.heading + angDiff(s.heading, T.rot) * e
    w.seat.y = s.y + (T.y - s.y) * e
    w.walk = 0
    w.act = Math.max(0, w.act - dt * 4)
    if (s.k >= 1) {
      // getting up later starts beside the bed on the side she came from
      w.from = approach(T, w.from ?? s)
      w.seat = { x: T.x, z: T.z, y: T.y, lean: T.lean ?? 0 }
      w.sit = 0
      w.swing = undefined
    } else return true
  }
  const seated = w.sit > 0.001 || w.lie > 0.001
  const leaving = seated && (w.path.length > 0 || !w.seat || Math.abs(w.seat.x - T.x) > 0.01 || Math.abs(w.seat.z - T.z) > 0.01)
  let busy = false
  if (leaving) {
    // Stands up first (from the seat to the point in front of it)
    w.sit = Math.max(0, w.sit - dt / SIT_TIME)
    w.lie = Math.max(0, w.lie - dt / SIT_TIME)
    w.act = Math.max(0, w.act - dt * 4)
    const k = ease(Math.max(w.sit, w.lie))
    if (w.seat && w.from) {
      w.x = w.from.x + (w.seat.x - w.from.x) * k
      w.z = w.from.z + (w.seat.z - w.from.z) * k
    }
    if (w.sit === 0 && w.lie === 0) w.seat = null
    return true
  }
  if (w.path.length) {
    const p = w.path[0]
    const dx = p.x - w.x
    const dz = p.z - w.z
    const d = Math.hypot(dx, dz)
    const dir = Math.atan2(dx, dz)
    const off = Math.abs(angDiff(w.heading, dir))
    w.heading += Math.max(-TURN * fast * dt, Math.min(TURN * fast * dt, angDiff(w.heading, dir)))
    // Slows down in bends and when approaching the last point; on the stairs a step at a time
    let left = d
    for (let k = 1; k < w.path.length; k++) left += Math.hypot(w.path[k].x - w.path[k - 1].x, w.path[k].z - w.path[k - 1].z)
    const want = Math.min(SPEED * (off > 0.9 ? 0.45 : 1) * fast, Math.max(0.35, left * 1.6) * fast, w.climb ? STAIR_SPEED : Infinity)
    // (stepping onto the stairs after hurrying to them: straight down to the stair pace)
    w.speed = Math.min(approachTo(w.speed, want, ACCEL * fast * dt), w.climb ? STAIR_SPEED : Infinity)
    const move = Math.min(d, w.speed * dt)
    if (d > 1e-4) {
      w.x += (dx / d) * move
      w.z += (dz / d) * move
    }
    if (d - move < 1e-3) {
      // onto or off the stairs, onto another level
      const reached = w.path.shift()
      if (reached?.at) {
        w.levelId = reached.at.level
        w.climb = reached.at.climb
      }
    }
    w.stride += (move / (w.climb ? STAIR_STRIDE : STRIDE)) * Math.PI * 2
    w.walk = Math.min(1, w.walk + dt * 5)
    w.act = Math.max(0, w.act - dt * 4)
    return true
  }
  // Arrived: stops, turns to the heading (stepping in place while turning), sits or lies down, then starts the activity
  w.speed = 0
  const off = angDiff(w.heading, T.rot)
  const turning = Math.abs(off) > 0.03
  if (turning) {
    const turn = Math.max(-TURN * 0.8 * dt, Math.min(TURN * 0.8 * dt, off))
    w.heading += turn
    w.stride += Math.abs(turn) * 1.6
    busy = true
  }
  const shuffle = turning ? Math.min(0.35, Math.abs(off)) : 0
  w.walk = approachTo(w.walk, shuffle, dt * 4)
  if (w.walk > 0.001) busy = true
  if (Math.abs(off) < 0.15 && T.pose !== 'stand' && w.walk < 0.2) {
    if (!w.seat) {
      w.seat = { x: T.x, z: T.z, y: T.y, lean: T.lean ?? 0 }
      w.from = { x: w.x, z: w.z }
    }
    if (T.pose === 'sit' && w.sit < 1) {
      w.sit = Math.min(1, w.sit + dt / SIT_TIME)
      busy = true
    }
    if (T.pose === 'lie' && w.lie < 1) {
      w.lie = Math.min(1, w.lie + dt / SIT_TIME)
      busy = true
    }
    const k = ease(Math.max(w.sit, w.lie))
    w.x = w.from!.x + (w.seat.x - w.from!.x) * k
    w.z = w.from!.z + (w.seat.z - w.from!.z) * k
  }
  // Settled: activity (if it changed, drops the old one first and switches to the new one)
  const settled = T.pose === 'stand' ? !turning && w.walk < 0.05 : Math.max(w.sit, w.lie) > 0.99
  const next = T.activity ?? 'idle'
  if (next !== w.activity) {
    w.act = Math.max(0, w.act - dt * 3)
    if (w.act === 0) {
      w.activity = next
      w.actSince = t
    }
    busy = true
  } else if (settled && w.act < 1) {
    if (w.act === 0) w.actSince = t
    w.act = Math.min(1, w.act + dt * 1.6)
    busy = true
  }
  // Looking around and blinking
  if (t > w.look.next) {
    const free = w.activity === 'idle' || w.activity === 'tv' ? 1 : 0.25
    w.look.tYaw = (rnd(w.seed, t) - 0.5) * 1.1 * free
    w.look.tPitch = (rnd(w.seed + 3, t) - 0.4) * 0.25 * free
    w.look.next = t + 2 + rnd(w.seed + 7, t) * 4
  }
  w.look.yaw += (w.look.tYaw - w.look.yaw) * Math.min(1, dt * 2.5)
  w.look.pitch += (w.look.tPitch - w.look.pitch) * Math.min(1, dt * 2.5)
  if (t > w.blink.next) {
    w.blink.until = t + 0.13
    w.blink.next = t + 2.5 + rnd(w.seed + 11, t) * 3.5
  }
  return busy
}

/*
 * The realistic woman (BaseHuman.tsx, loaded only when someone wears one of her outfits). While the faucets run she washes
 * her hands at the nearest faucet for a few seconds (kit/water.ts > WASH_TIME); while the shower runs she undresses into a towel in the bathroom, drops the towel at the
 * shower or tub and showers or soaks (shower and tub take turns when both exist); when the water stops she stands in her
 * towel for a while and dresses again. The plan's other people go on without her meanwhile.
 */
type BaseModule = typeof import('./BaseHuman')
let baseModule: BaseModule | null = null
function useBaseModule(need: boolean) {
  const [m, setM] = useState(baseModule)
  useEffect(() => {
    if (need && !m)
      void import('./BaseHuman').then((x) => {
        baseModule = x
        setM(x)
      })
  }, [need, m])
  return m
}
/**
 * At the pool: into a swimsuit at the nearest wardrobe (swimChange, swimDress), swimming laps (swim) or in the hot tub
 * (tubIn), then a towel on at the water (swimDry), back to the wardrobe in it and into her day clothes (swimHome); in the
 * routine tour, when she goes on to the next routine in her swimsuit, just out of the water (swimOut)
 */
type PoolStage = 'swimChange' | 'swimDress' | 'swim' | 'tubIn' | 'swimDry' | 'swimHome' | 'swimOut'
type Stage = 'wash' | 'change' | 'towel' | 'bathe' | 'dry' | 'bathDress' | 'bedChange' | 'bedDress' | 'bedSlippers' | 'bedSit' | 'bedLie' | 'wakeChange' | 'wakeDress' | 'chooseChange' | 'chooseDress' | PoolStage
interface Routine {
  stage: Stage
  bath: Bath | null
  /** The plan spot kept for her meanwhile (her bed at bedtime, her next spot in the morning) */
  keep?: Spot
  /** Where she changes into the towel on the way to the bath and back into her clothes after (dressingSpot) */
  dress?: Spot
  /** When the stage began (clock) */
  since: number
  /** Swimming: when she started back to the ladder (clock) and from where */
  exit?: { t: number; x: number; z: number }
  /** Changing into an outfit picked in the People panel (useView.outfitPicks), maybe at a wardrobe on another floor */
  pick?: boolean
  /** A change of outfit started in her towel: dressing unwraps it first */
  towel?: boolean
}
/**
 * Whether undressing ends in the towel and dressing starts from it: the bath (and dressing after it, or after the pool in
 * the towel she dried off with); a plain change of outfit has no towel
 */
const towelOf = (R: Routine | null) => !R || R.stage === 'change' || R.stage === 'bathDress' || R.stage === 'swimHome' || Boolean(R.towel)
/** Seconds she stays in her towel at the bath after wrapping it on, before walking off to dress */
const DRY_TIME = 4
const WEAR: Record<Stage, 'clothes' | 'barefoot' | 'towel' | 'none'> = {
  wash: 'clothes',
  change: 'clothes',
  towel: 'towel',
  bathe: 'none',
  // out of the water: wraps the towel on at the bath (towelOn), walks to her dressing spot in it, dresses there
  dry: 'none',
  bathDress: 'towel',
  bedChange: 'clothes',
  bedDress: 'clothes',
  // into bed: out of the slippers beside it, sits on the edge, lies down, the blanket up to her waist
  bedSlippers: 'clothes',
  bedSit: 'barefoot',
  bedLie: 'barefoot',
  wakeChange: 'clothes',
  wakeDress: 'clothes',
  // choosing an outfit: she changes into the one she picked at the wardrobe
  chooseChange: 'clothes',
  chooseDress: 'clothes',
  swimChange: 'clothes',
  swimDress: 'clothes',
  swim: 'clothes',
  tubIn: 'clothes',
  swimDry: 'clothes',
  swimOut: 'clothes',
  // the swimsuit under the towel on the way back
  swimHome: 'towel',
}
/** Her swimsuits, one after another (baseOutfits.ts > SWIMWEAR) */
const SWIMSUITS: Outfit[] = ['bikini', 'strapless', 'knitBikini']
/** Family friendly mode (camera.ts > useView.family): the modest swim set and pajamas only */
const FAMILY_SWIM: Outfit = 'swimSet'
const FAMILY_NIGHT: Outfit = 'pajamas'
/** In family friendly mode a revealing choice gives way to the modest one */
const modest = (o: Outfit | null, fallback: Outfit) => (o && useView.getState().family && isRevealing(o) ? fallback : o)
/** Swimming: speed (m/s), how far the body's middle is from her feet (the root), the root's depth, the body's tilt from level */
const SWIM_SPEED = 0.55
const SWIM_MID = 0.85
const SWIM_Y = -0.07
const SWIM_TILT = 0.17
/**
 * Where she is in the pool after `s` meters: from the ladder to one end of her lane, then laps between its ends; heading
 * along the way. Swimming back (`exit`): straight from where she was to the ladder, `done` when there.
 */
function swimAt(pool: PoolSpots, s: number, exit?: { from: { x: number; z: number }; s: number }) {
  const along = (a: { x: number; z: number }, b: { x: number; z: number }, d: number) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const k = Math.min(1, d / len)
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z), left: len - d }
  }
  if (exit) {
    const p = along(exit.from, pool.ladder, exit.s)
    return { ...p, done: p.left <= 0 }
  }
  const [a, b] = pool.lane
  const first = Math.hypot(a.x - pool.ladder.x, a.z - pool.ladder.z)
  if (s < first) return { ...along(pool.ladder, a, s), done: false }
  const lap = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const k = s - first
  const n = Math.floor(k / lap)
  return { ...(n % 2 ? along(b, a, k - n * lap) : along(a, b, k - n * lap)), done: false }
}
/** Good weather for the pool (HA's weather entity; without one, any day) */
const POOL_SKIES = ['clear', 'partly', 'cloudy', 'wind']

/** Her garments for an outfit setting ('w-sundress' is the sundress) */
const garment = (o: PersonOutfit) => (o.startsWith('w-') ? o.slice(2) : 'crop') as Outfit
/** Seconds the person has been at this activity once it fully started (0 before) */
const doing = (w: Walker, a: Activity, t: number) => (w.activity === a && w.act > 0.99 && w.target.activity === a ? t - w.actSince : 0)
/** Her nightwear, one after another (baseOutfits.ts > SLEEPWEAR; not imported here: that module loads with her) */
const NIGHTWEAR: Outfit[] = ['chemise', 'nightgown', 'pajamas', 'sleepCami']
/** Seconds she looks over a dress at the wardrobe before changing into a new outfit (the routine tour's "choose") */
const CHOOSE_TIME = 5
/** Seconds someone stylized looks over what they picked at the wardrobe before they wear it (they have no undressing of their own) */
const TRY_TIME = 2.5
/** Stages in the water, the towel or a swimsuit: an outfit picked then is what she puts on afterwards */
const WET: Stage[] = ['change', 'towel', 'bathe', 'dry', 'bathDress', 'swimChange', 'swimDress', 'swim', 'tubIn', 'swimDry', 'swimHome', 'swimOut']
/** Outfits she may pick at the wardrobe: day clothes, not gowns, exercise wear or swimsuits */
const PICKS = WOMAN_OUTFITS.filter((o) => !['w-gown', 'w-roseGown', 'w-blueBallGown', 'w-fairyGown', 'w-tennisDress', 'w-yogaBlue', 'w-bikini', 'w-strapless', 'w-knitBikini', 'w-swimSet', 'w-lehenga', 'w-lehengaGold', 'w-beachCoverup', 'w-boPeep', 'w-princess', 'w-genie'].includes(o))
/** Seconds she sits on the edge of the bed before lying down */
const BED_SIT = 1.4
/** The duvet color of the bed at a spot (furniture.tsx > Bed) */
function duvetAt(level: Level, s: { x: number; z: number }) {
  let best: { top?: string } | null = null
  let bd = 1.6
  for (const it of level.items) {
    if (it.kind !== 'bed') continue
    const d = Math.hypot(it.x - s.x, it.z - s.z)
    if (d < bd) {
      bd = d
      best = it
    }
  }
  return best?.top ?? '#8f9ef0'
}
const WATER = new THREE.MeshStandardMaterial({ color: '#9cc9df', transparent: true, opacity: 0.78, roughness: 0.08 })

/** Candles for her long soak (the routine tour): three pillar candles on the tub's back rim, flames flickering */
const WAX = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.7 })
const FLAME = new THREE.MeshBasicMaterial({ color: '#ffc96b' })
const CANDLES: [number, number][] = [
  [-0.56, 0.1],
  [-0.45, 0.07],
  [0.58, 0.12],
]
function TubCandles({ level }: { level: Level }) {
  const tub = level.items.find((i) => i.kind === 'bathtub')
  const flames = useRef<(THREE.Mesh | null)[]>([])
  useAmbient(Boolean(tub))
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    flames.current.forEach((f, k) => f?.scale.set(1, 0.85 + 0.25 * Math.sin(t * 11 + k * 2.1) * Math.sin(t * 5.3 + k), 1))
  })
  if (!tub) return null
  return (
    <group position={[tub.x, tub.y ?? 0, tub.z]} rotation-y={tub.rot}>
      {CANDLES.map(([x, h], k) => (
        <group key={k} position={[x, 0.55, -0.33]}>
          <mesh material={WAX} position={[0, h / 2, 0]} raycast={() => {}}>
            <cylinderGeometry args={[0.025, 0.025, h, 14]} />
          </mesh>
          <mesh ref={(m) => void (flames.current[k] = m)} material={FLAME} position={[0, h + 0.018, 0]} raycast={() => {}}>
            <coneGeometry args={[0.008, 0.032, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/**
 * Where everyone was when the people were hidden: shown again in the same scene and plan they go on from there (a fresh
 * start dealt the spots out anew, so whoever stood somewhere changed on every Hide and Show).
 */
let kept: { walkers: (Walker | null)[]; scene: THREE.Scene; levels: Level[] } | null = null

function Crowd({ plan, level }: { plan: PeoplePlan; level: Level }) {
  const outfits = useView((s) => s.outfits)
  const residents = useView((s) => s.residents)
  const tour = useTour((s) => s.step)
  // only someone of the household (the routine tour takes her from any slot)
  const wi = outfits.slice(0, tour ? MAX : residents).findIndex(isWoman)
  // everyone in one of her outfits is drawn as a realistic woman (loaded as soon as one is picked); the routines are the first one's
  const picking = useView((s) => Object.values(s.outfitPicks).some(isWoman))
  const base = useBaseModule(wi >= 0 || picking || outfits.slice(0, residents).some(isWoman))
  const tourNightPick = useTour((s) => s.night)
  const family = useView((s) => s.family)
  // family friendly: a revealing night dress picked in the tour becomes pajamas
  const tourNight = family ? modest(tourNightPick, FAMILY_NIGHT) : tourNightPick
  const slippers = useTour((s) => s.slippers)
  const flow = useWaterRunning()
  // the routine tour runs the water itself (dev/Tour.tsx)
  const water = tour === 'tub' || tour === 'soak' || tour === 'shower' ? 'shower' : tour === 'wash' ? 'sink' : tour ? 'none' : flow
  // tour steps that end in her bed (she changes into nightwear for them)
  const bedTour = tour === 'sleep' || tour === 'readBed'
  const baths = useMemo(() => bathSpots(level), [level])
  const faucets = useMemo(() => faucetSpots(level), [level])
  const routine = useRef<Routine | null>(null)
  // people at a wardrobe (or on their way) for an outfit picked in the People panel, and what they do there: look it over, or
  // (another realistic woman) undress and dress. The first one changing between her outfits does it in her routine (chooseChange)
  const errands = useRef(new Map<number, 'choose' | 'undress' | 'dressOn'>())
  // an outfit picked at night stays on until morning (no nightwear again)
  const keepOn = useRef(false)
  const turns = useRef(0)
  // at bedtime she changes into nightwear (a different one each night) and back into her day outfit in the morning
  // (for whoever wears her outfits: someone else starts in their day outfit)
  const [night, setNight] = useState<{ wi: number; outfit: Outfit | null }>({ wi, outfit: null })
  // family friendly turned on while she wears a revealing night dress or swimsuit: she wears the modest one instead
  const nightwear = family ? modest(night.wi === wi ? night.outfit : null, FAMILY_NIGHT) : night.wi === wi ? night.outfit : null
  // for the pool she changes into a swimsuit (a different one each time, or the tour's pick)
  const [swim, setSwim] = useState<{ wi: number; outfit: Outfit | null }>({ wi, outfit: null })
  const swimwear = family ? modest(swim.wi === wi ? swim.outfit : null, FAMILY_SWIM) : swim.wi === wi ? swim.outfit : null
  const swims = useRef(0)
  const tourSwim = useTour((s) => s.swimsuit)
  const poolTime = useTour((s) => s.poolTime)
  const pool = useMemo(() => poolSpots(level), [level])
  const hotTub = useMemo(() => hotTubSpots(level), [level])
  // where she should be at the pool now: the tour's step, else a life trigger
  const want: PoolTime | null = isPoolTime(tour) ? tour : tour ? null : poolTime
  const wearing = nightwear ?? swimwear ?? (wi >= 0 ? garment(outfits[wi]) : 'crop')
  const worn = useRef<Outfit>(wearing)
  useEffect(() => void (worn.current = wearing), [wearing])
  const nights = useRef(0)
  // swimming: her heading in the water (eased at the turns), the stage it belongs to, where she is (for the debug hook)
  const swimHeading = useRef(0)
  const swimSince = useRef(-1)
  const swimPos = useRef<{ x: number; z: number; heading: number } | null>(null)
  // life: when she next considers the pool (clock), and when her time there ends (Date.now)
  const poolCheck = useRef(30)
  const poolUntil = useRef(0)
  // whether she already changed into a new outfit during this "choose" step
  const chosen = useRef(false)
  useEffect(() => void (chosen.current = false), [tour])
  // the routine tour moved on while she was in her towel: she goes on in it (scene/tour.ts; see tickRoutine > dressFor)
  // until a routine changes her or family friendly mode wants her dressed
  const towelled = useRef(false)
  const bed = useRef<Spot | null>(null)
  const assign = useRef(() => {})
  const tubWater = useRef<THREE.Mesh>(null)
  const walkers = useRef<(Walker | null)[]>(Array(MAX).fill(null))
  const refs = useRef<(HumanRefs | null)[]>(Array(MAX).fill(null))
  const registers = useMemo(() => Array.from({ length: MAX }, (_, i) => (r: HumanRefs | null) => void (refs.current[i] = r)), [])
  const invalidate = useThree((s) => s.invalidate)
  // Idle people still breathe, look around and do their activity: frames at the ambient rate
  useAmbient(true)
  const stored = useLayout((s) => s.layout?.levels) ?? NO_LEVELS
  const levels = useMemo(() => (stored.length ? stored : [level]), [stored, level])
  const scene = useThree((s) => s.scene)
  useLayoutEffect(() => {
    const ws = walkers.current
    if (kept && kept.scene === scene && kept.levels === stored && !ws.some(Boolean)) kept.walkers.forEach((w, i) => void (ws[i] = w))
    kept = null
    return () => {
      kept = { walkers: [...ws], scene, levels: stored }
    }
  }, [scene, stored])
  // the level the plan's spots are on (the routine tour may plan her on the next routine's floor)
  const goal = levels.find((l) => l.id === plan.levelId) ?? level
  const elevation = (id: string) => levels.find((l) => l.id === id)?.elevation ?? 0

  // When the plan changes: give each spot to the nearest person (someone already there stays), set up a walking route if needed
  useEffect(() => {
    assign.current = () => {
    const ws = walkers.current
    // a level that is gone (another home opened, a floor deleted): they are on the viewed one
    for (const w of ws)
      if (w && !levels.some((l) => l.id === w.levelId)) {
        w.levelId = level.id
        w.climb = null
        w.path = w.path.filter((p) => !p.at)
      }
    const firstTime = ws.every((w) => !w)
    const door = arrival(levels, level)
    // during her routine she keeps her own spot and the plan goes on with one person less
    const away = routine.current && wi >= 0 && ws[wi] ? wi : -1
    const keep = away >= 0 ? routine.current?.keep : undefined
    const k = keep ? plan.spots.findIndex((s) => same(s, keep)) : -1
    // so do those changing at a wardrobe
    const busy = new Set([...errands.current.keys()].filter((i) => ws[i]))
    if (away >= 0) busy.add(away)
    const spots = plan.spots.filter((_, j) => j !== k).slice(0, Math.max(0, Math.min(MAX, plan.spots.length) - busy.size))
    // the routine tour with nothing for her on this floor (her own routine starts from where she is, or the tour is about to
    // switch floors): she stops and stands where she is instead of roaming to a window or a desk
    const me = wi >= 0 ? ws[wi] : null
    if (plan.hold && me && away < 0) {
      const at = me.from && (me.sit > 0 || me.lie > 0) ? me.from : { x: me.x, z: me.z }
      // her next routine is on another floor: she walks there by the stairs and waits at the top or the bottom of them
      const off = me.levelId !== goal.id || me.climb
      const way = off ? pathTo(levels, goal, me, at, { x: at.x, z: at.z, y: 0, rot: me.heading, pose: 'stand', roomId: null }) : []
      let k = way.length - 1
      while (k >= 0 && !(way[k].at?.level === goal.id && !way[k].at?.climb)) k--
      if (k >= 0) {
        const end = way[k]
        // facing on along the stairs
        const prev = way[k - 1] ?? at
        const rot = Math.atan2(end.x - prev.x, end.z - prev.z)
        if (Math.hypot(me.target.x - end.x, me.target.z - end.z) > 0.01 || me.target.activity !== 'idle') {
          me.target = { x: end.x, z: end.z, y: 0, rot, pose: 'stand', roomId: roomAt(goal.rooms, end.x, end.z)?.id ?? null, activity: 'idle' }
          me.app = { x: end.x, z: end.z }
          me.path = way.slice(0, k + 1)
        }
      } else if (me.target.pose !== 'stand' || me.target.activity !== 'idle' || me.path.length) {
        me.target = { x: at.x, z: at.z, y: 0, rot: me.heading, pose: 'stand', roomId: me.target.roomId, activity: 'idle' }
        me.app = { x: at.x, z: at.z }
        me.path = []
      }
      ws.forEach((_, i) => void (i !== wi && (ws[i] = null)))
      peopleDebug.plan = plan
      invalidate()
      return
    }
    // fewer spots than people (a guest's room went quiet): the last to come leave, never the realistic woman while anyone is
    // home (leaving by distance dropped her now and then, and she came back in through the front door)
    const here = ws.flatMap((w, i) => (w && !busy.has(i) ? [i] : [])).sort((a, b) => Number(b === wi) - Number(a === wi) || a - b)
    const free = new Set(here.slice(0, spots.length))
    const assigned = new Set<number>()
    for (const s of spots) {
      let best = -1
      let bd = Infinity
      // the routine tour's spot is hers (the nearest person could be someone else, who then leaves)
      const hers = (tour != null || poolTime != null) && wi >= 0 && !busy.has(wi) && s === spots[0]
      if (hers && ws[wi]) best = wi
      else for (const i of free) {
        if (hers) break
        const w = ws[i]!
        const d = same(w.target, s) ? -1 : Math.hypot(w.x - s.x, w.z - s.z)
        if (d < bd) {
          bd = d
          best = i
        }
      }
      if (best < 0) {
        // New person: in place on first load, entering through the front door when arriving later
        best = hers ? wi : ws.findIndex((w, i) => !w && !assigned.has(i) && !busy.has(i))
        if (best < 0) continue
        const start = firstTime || !door ? { x: s.x, z: s.z } : door
        const w = newWalker(s, start, firstTime || !door, best, firstTime || !door ? level.id : door.levelId)
        if (!firstTime && door) w.path = pathTo(levels, goal, w, start, { ...s, ...w.app })
        ws[best] = w
      } else {
        free.delete(best)
        const w = ws[best]!
        if (!same(w.target, s)) {
          // Someone getting up from the toilet flushes it
          if (w.target.use === 'toilet' && w.sit > 0.5) play('flush', { x: w.target.x, y: 0.5, z: w.target.z })
          // If sitting, sets off from the point where they stand up
          const from = w.from && (w.sit > 0 || w.lie > 0) ? w.from : { x: w.x, z: w.z }
          w.target = s
          w.app = approach(s, from)
          w.path = pathTo(levels, goal, w, from, { ...s, ...w.app })
        } else w.target = s
      }
      assigned.add(best)
    }
    // People dropped from the plan disappear
    ws.forEach((_, i) => {
      if (!assigned.has(i) && !busy.has(i)) ws[i] = null
    })
    peopleDebug.plan = plan
    invalidate()
    }
    assign.current()
  }, [plan, level, levels, goal, invalidate, wi, tour, poolTime])
  // another person in her outfits (or none): the routine starts over
  useEffect(() => {
    routine.current = null
    towelled.current = false
  }, [wi])
  // an outfit put on at once (picked twice) replaces nightwear and a swimsuit too, unless she is in the water or a towel
  const outfitNow = useView((s) => s.outfitNow)
  const seenNow = useRef(outfitNow.n)
  useEffect(() => {
    if (seenNow.current === outfitNow.n) return
    seenNow.current = outfitNow.n
    if (outfitNow.slot !== wi || (routine.current && WET.includes(routine.current.stage))) return
    keepOn.current = true
    useTour.getState().setPoolTime(null)
    setNight({ wi, outfit: null })
    setSwim({ wi, outfit: null })
  }, [outfitNow, wi])
  // nobody left to walk to a wardrobe (hidden, Edit): what was picked is worn at once
  useEffect(
    () => () => {
      const v = useView.getState()
      for (const [i, o] of Object.entries(v.outfitPicks)) {
        v.clearPick(Number(i))
        v.setOutfit(Number(i), o)
      }
    },
    [],
  )

  const setOff = (i: number, on: Level, s: Spot) => walkTo(walkers.current[i]!, levels, on, s)
  /** Outfits picked in the People panel: sends people to a wardrobe, where they change (the realistic woman: tickRoutine) */
  const tickPicks = (t: number) => {
    const v = useView.getState()
    const wear = (i: number, o: PersonOutfit) => {
      v.clearPick(i)
      v.setOutfit(i, o)
    }
    let back = false
    // picked twice (worn already) or dropped: on with their day
    for (const [i, step] of errands.current) {
      const w = walkers.current[i]
      // the new clothes are on
      const dressed = step === 'dressOn' && (!base || !w || !isWoman(v.outfits[i]) || doing(w, 'dressOn', t) > base.undressTime(garment(v.outfits[i]), false) + 0.4)
      if (!w || (step === 'dressOn' ? dressed : !v.outfitPicks[i])) {
        errands.current.delete(i)
        back = true
      }
    }
    for (const [key, o] of Object.entries(v.outfitPicks)) {
      const i = Number(key)
      const w = walkers.current[i]
      const R = i === wi ? routine.current : null
      if (!w || tour || plan.mode === 'away' || (R && WET.includes(R.stage))) wear(i, o)
      else if (o === v.outfits[i] && !(i === wi && (nightwear || swimwear))) v.clearPick(i)
      else if (errands.current.has(i)) {
        const step = errands.current.get(i)
        if (step === 'undress' && base && doing(w, 'undress', t) > base.undressTime(garment(v.outfits[i]), false) + 0.4) {
          wear(i, o)
          if (isWoman(o)) {
            // the shoes they stepped out of go into the wardrobe
            const r = refs.current[i]
            if (r) base.keepParked(r, [])
            errands.current.set(i, 'dressOn')
            walkTo(w, levels, goal, { ...w.target, activity: 'dressOn' }, [])
          } else {
            errands.current.delete(i)
            back = true
          }
        } else if (step === 'choose' && doing(w, 'choose', t) > TRY_TIME) {
          errands.current.delete(i)
          wear(i, o)
          back = true
        }
      } else if (i === wi && isWoman(o)) continue
      else if (!R || R.stage === 'wash') {
        if (R) routine.current = null
        const c = closetSpot(levels, goal, w)
        const step = i !== wi && base && isWoman(v.outfits[i]) ? 'undress' : 'choose'
        setOff(i, c.level, { ...c.spot, activity: step })
        errands.current.set(i, step)
        back = true
      }
    }
    if (back) assign.current()
    // (no frames come by themselves in lite mode)
    if (Object.keys(v.outfitPicks).length) invalidate()
  }

  /** Her routine for this frame: starts, advances or ends it (walking her to the next spot) */
  const tickRoutine = (t: number) => {
    const ws = walkers.current
    const w = wi >= 0 ? ws[wi] : null
    if (errands.current.has(wi)) return
    const R = routine.current
    const send = (s: Spot, path?: { x: number; z: number }[], on = goal) => walkTo(w!, levels, on, s, path)
    const go = (stage: Stage, bath: Bath | null, s: Spot, path?: { x: number; z: number }[], keep?: Spot, dress?: Spot) => {
      routine.current = { stage, bath, since: t, keep: keep ?? R?.keep, dress: dress ?? R?.dress, pick: R?.pick }
      send(s, path)
    }
    const end = () => {
      routine.current = null
      assign.current()
    }
    const near = <S,>(list: S[], at: (s: S) => { x: number; z: number }): S =>
      [...list].sort((a, b) => Math.hypot(at(a).x - w!.x, at(a).z - w!.z) - Math.hypot(at(b).x - w!.x, at(b).z - w!.z))[0]
    // the kind of bath the tour asks for (when the home has it), else any
    const bathKind = (): Bath['kind'] | null => {
      const kind = tour === 'soak' ? 'tub' : tour
      return (kind === 'tub' || kind === 'shower') && baths.some((b) => b.kind === kind) ? kind : null
    }
    // the water still runs for this bath (in the tour: the step asks for this kind of bath)
    const bathOn = (b: Bath) => water === 'shower' && (!tour || (bathKind() ?? b.kind) === b.kind)
    const fam = useView.getState().family
    // the next routine changes her itself: nightwear for bed, a swimsuit at the pool, a towel for the bath, a new outfit
    const changesHer = bedTour || want != null || tour === 'choose' || water === 'shower'
    // Between routines in the tour she goes on in what she wears. In family friendly mode she dresses first when that does
    // not suit the next routine: a towel, or a swimsuit away from the pool; pajamas are fine indoors, not for answering the
    // door or in the garden. Outside the tour she gets dressed as always.
    const dressFor = (what: 'towel' | 'swim' | 'night') => !tour || (fam && !changesHer && (what !== 'night' || tour === 'door' || tour === 'garden'))
    // her day outfit (family friendly: never a revealing one)
    const day = () => garment(fam && isRevealing(outfits[wi]) ? MODEST_OUTFIT : outfits[wi])
    // where she is now, as a spot (for the wardrobe nearest to her)
    const here = (): Spot => ({ ...w!.target, x: w!.x, z: w!.z })
    const toBath = () => {
      // shower and tub take turns when the home has both
      const kinds = [...new Set(baths.map((b) => b.kind))]
      const kind = bathKind() ?? kinds[turns.current++ % kinds.length]
      const bath = near(baths.filter((b) => b.kind === kind), (b) => b.change)
      // she undresses into the towel at the first closet on the way (or just inside the bathroom door); already in her towel
      // (the tour moved on from another bath) she goes straight to the water
      const spot = dressingSpot(level, { x: w!.x, z: w!.z }, bath)
      if (towelled.current) go('towel', bath, { ...bath.towel, activity: 'towelOff' }, undefined, undefined, spot)
      else go('change', bath, { ...spot, activity: 'undress' }, undefined, undefined, spot)
    }
    // out of the water: the towel on beside the shower or tub, then back to the dressing spot to dress
    const dry = (bath: Bath) => go('dry', bath, { ...bath.towel, activity: 'towelOn' })
    const dressUp = (bath: Bath) => {
      // a swimsuit under the towel comes off too (the tour went from the pool to the bath)
      if (swimwear) {
        setSwim({ wi, outfit: null })
        worn.current = nightwear ?? day()
      }
      go('bathDress', bath, { ...(R?.dress ?? bath.change), activity: 'dressOn' })
    }
    // done with the bath: dressed again, or (the tour moved on) on to the next routine in the towel
    const wrap = (bath: Bath) => {
      if (dressFor('towel')) dressUp(bath)
      else {
        towelled.current = true
        end()
      }
    }
    // out of her clothes (or her towel): what she changes into, dressing in it at `s`
    type Change = 'bedChange' | 'wakeChange' | 'chooseChange' | 'swimChange'
    const changeInto = (stage: Change, s: Spot, path?: { x: number; z: number }[], keep?: Spot) => {
      // (started in her towel: dressing unwraps it; after undressing she has none)
      const fromTowel = towelled.current
      changeTo(stage, s, path, keep)
      routine.current!.towel = fromTowel
    }
    const changeTo = (stage: Change, s: Spot, path?: { x: number; z: number }[], keep?: Spot) => {
      if (stage === 'chooseChange') {
        // a different outfit each time (the next one stored as her outfit, so the tour panel and a reload keep it)
        const own = outfits[wi]
        const list = PICKS.filter((o) => o !== own && !(fam && isRevealing(o)))
        const picked = R?.pick ? useView.getState().outfitPicks[wi] : undefined
        const next = picked && isWoman(picked) ? picked : list[Math.floor(Math.random() * list.length)]
        if (!R?.pick) chosen.current = true
        else keepOn.current = true
        if (tour || R?.pick) {
          setNight({ wi, outfit: null })
          setSwim({ wi, outfit: null })
        }
        worn.current = garment(next)
        useView.getState().clearPick(wi)
        useView.getState().setOutfit(wi, next)
        go('chooseDress', null, { ...s, activity: 'dressOn' }, path, keep)
      } else if (stage === 'swimChange') {
        const next = fam ? FAMILY_SWIM : (tourSwim ?? SWIMSUITS[swims.current++ % SWIMSUITS.length])
        if (tour) setNight({ wi, outfit: null })
        setSwim({ wi, outfit: next })
        worn.current = next
        go('swimDress', null, { ...s, activity: 'dressOn' }, path, keep)
      } else {
        const next = stage === 'bedChange' ? (tourNight ?? (fam ? FAMILY_NIGHT : NIGHTWEAR[nights.current++ % NIGHTWEAR.length])) : null
        setNight({ wi, outfit: next })
        if (tour) setSwim({ wi, outfit: null })
        worn.current = next ?? (tour ? day() : garment(outfits[wi]))
        go(stage === 'bedChange' ? 'bedDress' : 'wakeDress', null, { ...s, activity: 'dressOn' }, path, keep)
      }
    }
    // a change of clothes at `s`: out of them first (in her towel she only dresses)
    const startChange = (stage: Change, s: Spot, keep: Spot, path?: { x: number; z: number }[]) =>
      towelled.current ? changeInto(stage, s, path, keep) : go(stage, null, { ...s, activity: 'undress' }, path, keep)
    // into bed: beside it on her side, facing out; slippers off there (when she wears them), then she sits on the edge
    const toBed = (bedSpot: Spot) => {
      const ax = Math.cos(bedSpot.rot)
      const az = -Math.sin(bedSpot.rot)
      // her own side of a double bed (the spot's offset from the bed's middle), so she never crosses it; a single bed from
      // the side she comes from
      const bedItem = level.items.filter((i) => i.kind === 'bed').sort((a, b) => Math.hypot(a.x - bedSpot.x, a.z - bedSpot.z) - Math.hypot(b.x - bedSpot.x, b.z - bedSpot.z))[0]
      const off = bedItem ? (bedSpot.x - bedItem.x) * ax + (bedSpot.z - bedItem.z) * az : 0
      const side = Math.abs(off) > 0.1 ? Math.sign(off) : (w!.x - bedSpot.x) * ax + (w!.z - bedSpot.z) * az >= 0 ? 1 : -1
      const rot = Math.atan2(side * ax, side * az)
      const at = (d: number) => ({ x: bedSpot.x + ax * side * d, z: bedSpot.z + az * side * d })
      const sit: Spot = { ...bedSpot, ...at(0.3), y: 0.5, rot, pose: 'sit', lean: 0, activity: 'idle' }
      if (slippers && NIGHTWEAR.includes(worn.current)) go('bedSlippers', null, { ...bedSpot, ...at(0.72), y: 0, rot, pose: 'stand', activity: 'slippersOff' }, undefined, bedSpot)
      else go('bedSit', null, sit, undefined, bedSpot)
      routine.current!.dress = sit
    }
    // life: now and then she goes to the pool on a fine afternoon (the lounger or a swim) and to the hot tub in the evening;
    // her time there ends after a while, or at once when the household goes to sleep or out
    if (!tour && wi >= 0 && base && t > poolCheck.current) {
      poolCheck.current = t + 60
      const T = useTour.getState()
      if (T.poolTime && (Date.now() > poolUntil.current || plan.mode !== 'home')) T.setPoolTime(null)
      else if (!T.poolTime && plan.mode === 'home' && Math.random() < 0.08) {
        const h = new Date().getHours()
        const sky = currentWeather(useHa.getState().entities).sky
        const lounger = routineSpot(level, 'lounge') != null
        const day = h >= 11 && h < 18 && POOL_SKIES.includes(sky)
        const pick: PoolTime | null = day && (pool || lounger) ? (pool && (!lounger || Math.random() < 0.5) ? 'swim' : 'lounge') : h >= 18 && h < 23 && hotTub && sky !== 'thunder' && sky !== 'storm' ? 'hotTub' : null
        if (pick) {
          poolUntil.current = Date.now() + (pick === 'swim' ? 6 : pick === 'lounge' ? 12 : 10) * 60_000
          T.setPoolTime(pick)
        }
      }
    }
    // also at night (like washing dishes); not while everyone is away
    if (!w || plan.mode === 'away' || !base) {
      if (R) end()
      return
    }
    // the view moved to another floor while she was at a routine: it ends there and the plan walks her over by the stairs;
    // a new routine waits until she is on the viewed floor
    const onFloor = w.levelId === level.id && !w.climb && goal.id === level.id
    if (R && !onFloor && !R.pick) {
      end()
      return
    }
    // changing at her own wish on another floor; done there she comes back. An outfit picked twice is on already
    if (R?.pick && R.stage === 'chooseChange' && !useView.getState().outfitPicks[wi]) {
      end()
      return
    }
    if (plan.mode !== 'sleep') keepOn.current = false
    // mid-way through an action (out of her clothes, the towel coming off): she finishes it before anything else
    const inAct = (a: Activity) => w.activity === a && w.target.activity === a && w.act > 0 && !w.path.length
    // the tour moved on: a change of clothes not wanted any more stops before she swaps them (once under way she finishes)
    const unwanted = (R?.stage === 'bedChange' && !bedTour) || (R?.stage === 'wakeChange' && !dressFor('night')) || (R?.stage === 'swimChange' && !want) || (R?.stage === 'chooseChange' && tour !== 'choose')
    if (R && tour && unwanted && !inAct('undress')) {
      end()
      return
    }
    // getting into bed when the bed is no longer her spot (morning, the tour moved on): the plan takes her from there
    // (her slippers coming off finish first)
    const intoBed = R?.stage === 'bedSlippers' || R?.stage === 'bedSit' || R?.stage === 'bedLie'
    if (intoBed && (!R.keep || (tour && !bedTour) || !plan.spots.some((s) => same(s, R.keep!))) && !(tour && inAct('slippersOff'))) {
      end()
      return
    }
    if (!R && !onFloor) return
    // an outfit picked in the People panel: to the wardrobe, out of what she wears and into it (instead of washing up or the pool)
    const picked = useView.getState().outfitPicks[wi]
    if (picked && isWoman(picked) && !tour && (!R || R.stage === 'wash')) {
      useTour.getState().setPoolTime(null)
      const c = closetSpot(levels, goal, w)
      routine.current = { stage: 'chooseChange', bath: null, since: t, pick: true }
      send({ ...c.spot, activity: 'undress' }, undefined, c.level)
      assign.current()
      return
    }
    if (!R) {
      if (water === 'sink' && faucets.length && (tour || !useSinkUse.getState().washed)) go('wash', null, { ...near(faucets, (f) => f), activity: 'wash' })
      // the pool: into a swimsuit first (in the tour also out of nightwear); at the pool edge into the water, at the hot tub
      // into it; done there: a towel on
      else if (want && !swimwear && (!nightwear || tour) && (w.target.use === 'lounger' || w.target.use === 'pool' || w.target.use === 'hotTub'))
        startChange('swimChange', swimChangeSpot(level, w.target), w.target)
      else if (want === 'swim' && swimwear && pool && w.target.use === 'pool' && doing(w, 'idle', t) > 0.4) go('swim', null, w.target, [], w.target)
      else if (want === 'hotTub' && swimwear && hotTub && w.target.use === 'hotTub' && w.target.pose === 'stand' && doing(w, 'idle', t) > 0.4)
        go('tubIn', null, hotTub.seat, [], w.target)
      else if (swimwear && !want && dressFor('swim')) {
        // off the lounger she stands up where she got on
        const at = (w.sit > 0.5 || w.lie > 0.5) && w.from ? w.from : { x: w.x, z: w.z }
        go('swimDry', null, { ...at, y: 0, rot: w.heading, pose: 'stand', roomId: w.target.roomId, activity: 'towelOn' }, [])
      }
      // choosing an outfit: after looking a dress over, she changes into it right there at the wardrobe (from nightwear too)
      else if (tour === 'choose' && !chosen.current && doing(w, 'choose', t) > CHOOSE_TIME) startChange('chooseChange', w.target, w.target, [])
      else if (water === 'shower' && baths.length) toBath()
      // in her towel when the next routine wants her dressed (family friendly): at the wardrobe nearest to her
      else if (towelled.current && dressFor('towel')) go('bathDress', null, { ...swimChangeSpot(level, here()), activity: 'dressOn' })
      // bedtime: to the wardrobe first, out of her clothes and into nightwear; in the morning the other way round
      // (the tour's night dress picked while she is in another one, or her towel on: she changes again)
      // (lying anywhere but a bed, on a sun lounger, is not bedtime)
      else if ((!nightwear || towelled.current || (tourNight && nightwear !== tourNight)) && !(keepOn.current && !tour) && w.target.pose === 'lie' && w.target.use === 'bed') {
        bed.current = w.target
        startChange('bedChange', changeSpot(level, w.target), w.target)
      } else if (nightwear && w.target.pose === 'lie' && w.target.use === 'bed' && w.lie < 0.5 && w.sit < 0.5 && !w.swing) toBed(w.target)
      // (in the tour, at the wardrobe nearest to her: the tour may have taken her to another floor since)
      else if (nightwear && w.target.pose !== 'lie' && dressFor('night'))
        startChange('wakeChange', tour ? swimChangeSpot(level, here()) : changeSpot(level, bed.current ?? w.target), w.target)
      if (routine.current) assign.current()
      return
    }
    const bath = R.bath!
    const changed = (a: Activity) => doing(w, a, t) > base.undressTime(worn.current, towelOf(R)) + 0.4
    switch (R.stage) {
      case 'bedChange':
      case 'wakeChange':
      case 'chooseChange':
      case 'swimChange':
        if (changed('undress')) changeInto(R.stage, w.target, [])
        break
      case 'bedDress':
        // (the tour moved on while she changed: she does not get into bed)
        if (changed('dressOn')) {
          if (tour && !bedTour) end()
          else toBed(R.keep ?? w.target)
        }
        break
      case 'wakeDress':
      case 'chooseDress':
      case 'swimDress':
      case 'swimHome':
      case 'bathDress':
        if (changed('dressOn')) end()
        break
      case 'swim':
        // done swimming: back to the ladder, out, and the towel on at the edge (in the tour, on to the next routine in her
        // swimsuit unless the clothing rule wants her dressed)
        if (want !== 'swim' && pool && !R.exit) {
          const p = swimAt(pool, (t - R.since) * SWIM_SPEED)
          R.exit = { t, x: p.x, z: p.z }
        }
        if (R.exit && pool && swimAt(pool, 0, { from: R.exit, s: (t - R.exit.t) * SWIM_SPEED }).done)
          go(dressFor('swim') ? 'swimDry' : 'swimOut', null, { ...pool.edge, activity: dressFor('swim') ? 'towelOn' : 'idle' }, [])
        break
      case 'tubIn':
        if (want !== 'hotTub' && hotTub) go(dressFor('swim') ? 'swimDry' : 'swimOut', null, { ...hotTub.side, activity: dressFor('swim') ? 'towelOn' : 'idle' })
        break
      case 'swimOut':
        if (doing(w, 'idle', t) > 0.2) end()
        break
      case 'swimDry':
        if (doing(w, 'towelOn', t) > base.TOWEL_ON_TIME + 1) {
          // the swimsuit comes off under the towel at the wardrobe: her day clothes go on there
          setSwim({ wi, outfit: null })
          worn.current = nightwear ?? garment(outfits[wi])
          go('swimHome', null, { ...swimChangeSpot(level, w.target), activity: 'dressOn' })
        }
        break
      case 'bedSlippers':
        if (doing(w, 'slippersOff', t) > base.SLIPPERS_OFF_TIME + 0.2) go('bedSit', null, R.dress!, [])
        break
      case 'bedSit':
        if (doing(w, 'idle', t) > BED_SIT) go('bedLie', null, { ...R.keep!, activity: R.keep!.activity === 'read' ? 'read' : 'sleep' }, [])
        break
      case 'bedLie':
        if (w.lie >= 1 && doing(w, w.target.activity ?? 'sleep', t) > 3) end()
        break
      case 'wash':
        if (water === 'shower' && baths.length) toBath()
        else if (!tour && doing(w, 'wash', t) > WASH_TIME) {
          sinkDone(true)
          end()
        } else if (water !== 'sink') end()
        break
      case 'change': {
        const done = changed('undress')
        if (!bathOn(bath)) {
          if (done) wrap(bath)
          else if (!tour || !inAct('undress')) end()
        } else if (done) go('towel', bath, { ...bath.towel, activity: 'towelOff' })
        break
      }
      case 'towel': {
        const off = doing(w, 'towelOff', t) > base.TOWEL_OFF_TIME + 0.3
        // into the cabin straight from its door; into the tub sitting down from beside it
        if (bathOn(bath)) {
          if (off) go('bathe', bath, bath.bathe, bath.kind === 'shower' ? [{ x: bath.bathe.x, z: bath.bathe.z }] : [])
        }
        // the tour moved on as the towel came off: it goes back on
        else if (tour && off) dry(bath)
        else if (!tour || !inAct('towelOff')) wrap(bath)
        break
      }
      case 'bathe':
        if (!bathOn(bath)) dry(bath)
        break
      case 'dry':
        if (doing(w, 'towelOn', t) > base.TOWEL_ON_TIME + (tour ? 0.3 : DRY_TIME)) wrap(bath)
        break
    }
  }

  const doorAt = useRef(0)
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = state.clock.elapsedTime
    tickPicks(t)
    tickRoutine(t)
    const R = routine.current
    // whoever washes at a sink turns it off after a moment and does something else (her routine does the same: tickRoutine)
    if (!tour)
      walkers.current.forEach((w, i) => {
        if (w?.target.use === 'sink' && !(R && i === wi) && doing(w, 'wash', t) > WASH_TIME && Date.now() > useSinkUse.getState().restUntil) sinkDone(wi < 0)
      })
    // her towel stays on until a routine takes it off (dressing, or at the water)
    const her = wi >= 0 ? walkers.current[wi] : null
    if (towelled.current && her && !her.path.length && (her.activity === 'dressOn' || her.activity === 'towelOff') && her.act > 0.5) towelled.current = false
    const towel = towelled.current
    peopleDebug.routine = { stage: R?.stage ?? null, bath: R?.bath?.kind ?? null, outfit: worn.current, chosen: chosen.current, towel }
    // water in the tub while she soaks (the tub draws its own only with a bound sensor)
    const tw = tubWater.current
    if (tw) {
      const soak = R?.stage === 'bathe' && R.bath?.kind === 'tub' && (walkers.current[wi]?.sit ?? 0) > 0.3
      tw.visible = soak
      if (soak) {
        const it = R.bath!.item
        tw.position.set(it.x, 0.33, it.z)
        tw.rotation.y = it.rot
      }
    }
    let moving = false
    const ae = level.elevation ?? 0
    // drawn on the viewed floor, or on stairs that reach it (seen coming up through the stairwell or coming down)
    const onView = (w: Walker) => (w.climb ? w.climb.lower === level.id || w.climb.upper === level.id : w.levelId === level.id)
    const feet = (w: Walker) => (elevation(w.climb ? w.climb.lower : w.levelId) - ae) * FLOOR_H + (w.climb ? stairRise(w.climb.item, w.x, w.z, FLOOR_H) : 0)
    const shown: boolean[] = []
    walkers.current.forEach((w, i) => {
      const r = refs.current[i]
      if (!r) return
      if (!w) {
        r.root.visible = false
        return
      }
      // off the viewed floor they hurry to the stairs
      moving = step(w, dt, t, onView(w) ? 1 : FAST) || moving
      const seen = (shown[i] = onView(w))
      r.root.visible = seen
      const y = feet(w)
      // Footstep sound: on each half of the walk cycle (quieter when turning in place); only where they are seen
      const foot = Math.floor(w.stride / Math.PI)
      if (foot !== w.foot) {
        if (w.walk > 0.25 && seen) stepAt(levels.find((l) => l.id === (w.climb?.lower ?? w.levelId)) ?? level, w.x, w.z, { gain: w.path.length ? 0.45 : 0.2, y: y + 0.05 })
        w.foot = foot
      }
      r.root.position.set(w.x, y, w.z)
      r.root.rotation.set(0, w.heading, 0, 'YXZ')
      // swimming: her body nearly level in the water along her lane, feet a little deeper (the water hides what is under it)
      const sw = i === wi && R?.stage === 'swim' && pool ? swimAt(pool, (t - R.since) * SWIM_SPEED, R.exit ? { from: R.exit, s: (t - R.exit.t) * SWIM_SPEED } : undefined) : null
      if (sw) {
        const h = (swimHeading.current = swimSince.current === R!.since ? swimHeading.current + angDiff(swimHeading.current, sw.heading) * Math.min(1, dt * 2.5) : sw.heading)
        swimSince.current = R!.since
        swimPos.current = { x: sw.x, z: sw.z, heading: h }
        r.root.position.set(sw.x - Math.sin(h) * SWIM_MID, SWIM_Y, sw.z - Math.cos(h) * SWIM_MID)
        r.root.rotation.set(Math.PI / 2 - SWIM_TILT, h, 0, 'YXZ')
        moving = true
      } else if (i === wi) swimPos.current = null
      const seat = w.seat ?? { y: w.target.y, lean: w.target.lean ?? 0 }
      const woman = isWoman(outfits[i]) && base
      const anim = {
        t: t + w.seed * 10,
        walk: w.walk,
        phase: w.stride + i,
        pace: Math.max(0.45, Math.min(1.15, w.speed / SPEED + (w.path.length ? 0 : 0.5))),
        sit: w.sit,
        lie: w.lie,
        seatY: seat.y,
        lean: seat.lean,
        activity: (sw ? 'swim' : w.activity) as Activity,
        act: sw ? 1 : w.act,
        actAge: t - w.actSince,
        reach: w.target.reach ?? 1,
        lookYaw: w.look.yaw,
        lookPitch: w.look.pitch,
        blink: t < w.blink.until,
        seed: w.seed,
      }
      if (woman) {
        // the blanket is the duvet of the bed she lies in
        if (w.lie > 0.5) base.setBlanket(r, duvetAt(level, w))
        // barefoot on the yoga mat (her shoes stay beside it)
        base.animateBase(r, { ...anim, leg: base.BASE_LEG }, i === wi && towel ? 'towel' : i === wi && R ? WEAR[R.stage] : w.activity === 'yoga' ? 'barefoot' : 'clothes', useView.getState().family, i === wi && towelOf(R))
      }
      else animateHuman(r, anim)
    })
    // A person reaching a closed door opens it (scene/doorTraffic.ts), checked five times per second
    if (t - doorAt.current > 0.2 || t < doorAt.current) {
      doorAt.current = t
      passDoors(level, walkers.current.flatMap((w) => (w && w.path.length && w.levelId === level.id && !w.climb ? [{ x: w.x, z: w.z }] : [])))
    }
    peopleDebug.persons = walkers.current.flatMap((w, i) => {
      // swimming: where her body is in the water (the walker stays at the pool edge)
      const sp = i === wi ? swimPos.current : null
      // hurrying off the viewed floor: the stairs they head for
      const next = w && !w.climb ? w.path.find((p) => p.at?.climb)?.at?.climb : null
      const mid = next ? stairMiddle(next.item) : null
      // on the stairs: the level they are heading for and how far along the steps they are (0 to 1)
      const to = w?.climb ? (w.path.find((p) => p.at && !p.at.climb)?.at?.level ?? null) : null
      const rise = w?.climb ? stairRise(w.climb.item, w.x, w.z, 1) : 0
      return w
        ? [
            {
              x: sp?.x ?? w.x,
              z: sp?.z ?? w.z,
              pose: (sp || w.lie > 0.5 ? 'lie' : w.sit > 0.5 ? 'sit' : 'stand') as Pose,
              walking: w.path.length > 0,
              roomId: w.target.roomId,
              activity: sp ? 'swim' : w.activity,
              heading: sp?.heading ?? w.heading,
              act: w.act,
              slot: i,
              levelId: w.levelId,
              y: feet(w),
              climbing: Boolean(w.climb),
              visible: Boolean(shown[i]),
              fast: !shown[i] && w.path.length > 0,
              stairs: next && mid ? { ...mid, y: (elevation(next.lower) - ae + 0.5) * FLOOR_H } : null,
              stairsTo: to,
              stairsDone: to && w.climb ? (to === w.climb.upper ? rise : 1 - rise) : 0,
            },
          ]
        : []
    })
    // Every frame while walking and sitting down (the shadow with it), at the ambient rate when idle
    if (moving) {
      markShadows(1)
      state.invalidate()
    }
  })

  return (
    <>
      {LOOKS.slice(0, MAX).map((look, i) =>
        isWoman(outfits[i]) && base ? (
          <base.BaseHuman key={`w${i}`} register={registers[i]} outfit={i === wi ? wearing : garment(outfits[i])} slippers={slippers} slot={i} />
        ) : (
          <Human key={i} look={outfits[i] === 'gown' ? GOWN_LOOK : outfits[i] === 'suit' ? SUIT_LOOK : look} register={registers[i]} />
        ),
      )}
      <mesh ref={tubWater} visible={false} material={WATER} raycast={() => {}}>
        <boxGeometry args={[1.44, 0.34, 0.59]} />
      </mesh>
      {tour === 'soak' && <TubCandles level={level} />}
    </>
  )
}

/** The people plan (alarm mode, motion sensors, household, time). Used by the scene and the People panel in the toolbar. */
export function usePeoplePlan() {
  const residents = useView((s) => s.residents)
  const viewed = useLayout((s) => activeLevel(s))
  // the routine tour plans her on the floor of her next routine (she walks there by the stairs; the view follows)
  const floor = useTour((s) => s.floor)
  const levels = useLayout((s) => s.layout?.levels)
  const level = (floor && levels?.find((l) => l.id === floor)) || viewed
  const entities = useHa((s) => s.entities)
  const registry = useHa((s) => s.registry)
  // Clock for the wait after motion ends and for bedtime (every 15 s)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(id)
  }, [])
  const ha = useMemo(() => Object.values(entities).find((e) => e.entity_id.startsWith('alarm_control_panel.'))?.state, [entities])
  // the routine tour (dev/Tour.tsx): night for sleeping, otherwise an afternoon at home
  const tour = useTour((s) => s.step)
  const poolTime = useTour((s) => s.poolTime)
  const night = tour === 'sleep' || tour === 'readBed'
  const alarm = night ? 'armed_night' : tour ? 'disarmed' : ha
  const at = tour && !night ? new Date(now).setHours(14, 0, 0, 0) : now
  // The faucets run (house water flow in the sink range): someone washes dishes at the kitchen sink
  // (with the realistic woman at home she washes her hands instead: Crowd)
  const outfits = useView((s) => s.outfits)
  const woman = outfits.slice(0, residents).some(isWoman)
  const faucet = useWaterRunning() === 'sink' && !woman
  const restUntil = useSinkUse((s) => s.restUntil)
  // (the clock runs up to 15 s late, never early)
  const noSink = !tour && now < restUntil
  const planned = useMemo(() => {
    if (!level) return null
    const p = planPeople({ level, entities, registry, alarm, now: at, residents, faucet, noSink })
    // a fresh light or motion would keep her up: the tour puts her in bed or in a chair itself
    // her other routines: the spot for each (routineSpot)
    // the pool: the lounger, the pool edge by the ladder, beside the hot tub
    const poolSeat = (k: PoolTime) => (k === 'lounge' ? routineSpot(level, 'lounge') : k === 'swim' ? (poolSpots(level)?.edge ?? null) : (hotTubSpots(level)?.side ?? null))
    const seat = tour === 'read' ? readSeat(level) : tour === 'sleep' ? tourBed(level) : tour === 'swim' || tour === 'hotTub' ? poolSeat(tour) : isRoutine(tour) ? routineSpot(level, tour, now) : null
    // (the tour shows her alone: nobody else for motion in other rooms)
    if (seat) return { ...p, count: 1, spots: [seat] }
    // nothing for her here (a bath or the sink: her own routine starts where she is; or the tour is about to switch
    // floors): she waits where she is rather than roaming (Crowd)
    if (tour) return { ...p, count: 1, spots: p.spots.slice(0, 1), hold: true }
    // her time at the pool in everyday life: her spot first, the others where the plan puts them
    const life = !tour && poolTime && p.mode === 'home' ? poolSeat(poolTime) : null
    return life ? { ...p, spots: [life, ...p.spots.filter((s) => !same(s, life))].slice(0, Math.max(1, p.spots.length)) } : p
  }, [level, entities, registry, alarm, at, now, residents, faucet, noSink, tour, poolTime])
  const plan = useMemo(() => (planned && level ? { ...planned, levelId: level.id } : planned), [planned, level])
  return { plan, level: viewed }
}

/** Draws the people (in view mode, when enabled). */
export function People() {
  const show = useView((s) => s.people)
  const mode = useLayout((s) => s.mode)
  const { plan, level } = usePeoplePlan()
  const visible = show && mode === 'view' && Boolean(plan && level)
  useEffect(() => {
    if (visible) return
    peopleDebug.plan = show ? plan : null
    peopleDebug.persons = []
  }, [visible, show, plan])
  if (!visible || !plan || !level) return null
  return <Crowd plan={plan} level={level} />
}
