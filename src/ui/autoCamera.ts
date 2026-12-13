import { useEffect, useRef } from 'react'
import { deviceClass, domainOf } from '@/ha/derive'
import { useHa } from '@/ha/store'
import type { HassEntity } from '@/ha/types'
import { bindingsOf } from '@/model/bindings'
import { CATALOG, sizeOf } from '@/model/catalog'
import { isOutdoor, isStreetSurface, roomAt } from '@/model/geometry'
import { FLOOR_H, useLayout } from '@/model/layoutStore'
import { bathSpots, dishSpot, faucetSpots } from '@/model/people'
import { CEILING, snapsToWall } from '@/model/rules'
import type { Item, Level, Room } from '@/model/types'
import { cameraApi, clickSlop, homeFlight, isWoman, useView, type CameraEase, type CameraGoal } from '@/scene/camera'
import type { Followed, Person } from '@/scene/follow'
import { glow } from '@/scene/glowState'
import { useWaterRunning } from '@/scene/kit/water'
import { useTour } from '@/scene/tour'
import { FADE_OUT, stopSaver, useSaver } from './screenSaver'

/*
 * The automatic camera: the one place that moves the camera by itself. Its options (ui/CameraCard.tsx, all remembered):
 * - Follow character (useView.follow): the realistic woman (else person 1), over the stairs too.
 * - Jump to what changes (useView.autoCamera): a light or switch, a door or window, a lock, a cover, the TV, the vacuum
 *   starting or docking, the faucet or shower (the water meter's flow), an alarm or a leak. Things on a wall are seen from in
 *   front; several things at once in one room are shown as the room. Motion sensors are left out (they change all the time).
 * - The screen saver (useView.saver, ui/screenSaver.ts): her while she moves, parts of the house one after another while she
 *   is still, a change at once, whatever the two options are. Its view never stands still (burn-in).
 *
 * Every moment it shows one thing, the first of: what the person does with the camera, a change, her, the saver's house
 * shots. Each is only a goal (where to look from); one loop eases the camera there with cameraApi.steer, from wherever it is
 * and however fast it moves, so going from one thing to the next never jumps or passes by the whole home.
 *
 * What changed pulses in a purple glow for 2 s once the camera is there (scene/glowState.ts). After a change it goes back to
 * her when it follows her, else to the original view (the one before it first moved, floor included). With both options on,
 * something else that moves (other people, pets, the robot vacuum, street life) is followed once she has been still for two
 * minutes, until she moves again. A thing that keeps changing is left alone until it calms down, and something changing
 * right beside what is shown only glows.
 *
 * The person moving the camera takes over for 10 s, and their view becomes the original one; turning, tilting or zooming
 * while it follows her only changes how she is seen. It is off in Edit, the walk, the plan view, the routine tour and behind
 * the Dashboard.
 */

/** Domains whose state changes are worth a look */
const DOMAINS = ['light', 'switch', 'fan', 'cover', 'lock', 'media_player', 'climate', 'vacuum', 'lawn_mower', 'valve', 'humidifier', 'water_heater', 'input_boolean', 'siren', 'alarm_control_panel']
/** binary_sensor device classes worth a look (doors and windows, safety); motion and presence are too frequent */
const SENSORS = ['door', 'window', 'opening', 'garage_door', 'moisture', 'smoke', 'gas', 'carbon_monoxide', 'safety', 'problem', 'tamper']
/**
 * Times in ms (tests shorten them): the wait after the person touched the view, how long a change is shown, how long she is
 * still before something else is followed, the least time on that, and how long it may be still before the next.
 */
export const autoCameraTimes = { pause: 10_000, shot: 15_000, still: 120_000, other: 15_000, rest: 20_000 }
/** How often it decides what to show (ms); moving this far (m) counts as moving, for this long (ms) */
const TICK = 250
const STEP = 0.25
const FRESH = 2000
/** Changes arriving within this window are taken together (a scene turning on several lights) */
const BURST = 450
/** The least time on a change once the camera is there (ms); longer with every further change in a row, up to the second number */
const HOLD = [4000, 10_000]
/** A change this near (m) to what is shown only glows */
const BESIDE = 2.5
/** This many changes of one entity within the time (ms) are flapping: it is left alone until it has calmed down */
const FLAPS = 4
const FLAP_MS = 30_000
/** The camera counts as arrived after this long (ms) at the latest */
const ARRIVE_MAX = 5000
/** Screen saver: how many of the last rooms are not shown again, and the longest still picture (ms) where the view does not drift */
const RECENT = 4
const STILL_CUT = 30_000

type Shot = { kind: 'item'; item: Item; levelId: string; why: string } | { kind: 'room'; roomId: string; levelId: string; why: string }
/** The view to return to */
type Original = NonNullable<ReturnType<typeof cameraApi.view>> & { levelId: string }
/** Something that moves: where it is now, and how to look at it */
type Mover = { key: string; x: number; y: number; z: number; eye: number; head: number; dist: number; polar: number }

/** Test hook (window.__homescape.autoCamera): what the camera shows (nothing, a change, her, another mover, the house) and the last move */
export const autoCameraDebug = { mode: 'home' as 'home' | 'shot' | 'her' | 'other' | 'house', following: null as string | null, moves: 0, last: null as null | { kind: string; id: string; levelId: string; why: string; at: number }, skipped: '' }

const worth = (id: string, a: HassEntity, b: HassEntity) => {
  if (a.state === b.state) return false
  if (['unavailable', 'unknown'].includes(a.state) || ['unavailable', 'unknown'].includes(b.state)) return false
  const dom = domainOf(id)
  if (dom === 'binary_sensor') return SENSORS.includes(deviceClass(b) ?? '')
  return DOMAINS.includes(dom)
}

/** Where to look at an item: its middle at about eye height, nearer for small things */
function shotOf(it: Item) {
  const [w, d] = sizeOf(it.kind, it.len, it.len2)
  const y = CEILING.includes(it.kind) ? 2.1 : Math.min(1.4, Math.max(0.4, CATALOG[it.kind].labelY * 0.45 + (it.y ?? 0)))
  const dist = Math.min(11, Math.max(5.6, 4.4 + Math.max(w, d) * 2.2))
  return { y, dist }
}

/** Whom the camera follows: whoever wears one of the realistic woman's outfits, else person 1 */
function followed(persons: Person[]): Person | null {
  const v = useView.getState()
  const slot = Math.max(0, v.outfits.slice(0, v.residents).findIndex(isWoman))
  return persons.find((p) => p.slot === slot) ?? persons[0] ?? null
}

/** Where the things that move are (three code, loaded once it is needed) */
const loadLife = () => Promise.all([import('@/scene/follow'), import('@/scene/People'), import('@/scene/petsDebug'), import('@/scene/streetPlan')]).then(([f, people, pets, street]) => ({ follower: f.follower, followEase: f.followEase, holdWalls: f.holdWalls, people: people.peopleDebug, pets: pets.petsDebug, robots: pets.robotsDebug, street: street.streetDebug }))
type Life = Awaited<ReturnType<typeof loadLife>>
type Follower = ReturnType<Life['follower']>

/** Everything that can be followed instead of her, the most interesting first */
function movers(life: Life, her: number | null): Mover[] {
  const L = useLayout.getState()
  const ground = -(L.layout?.levels.find((l) => l.id === L.levelId)?.elevation ?? 0) * FLOOR_H
  const street = { y: ground, eye: 1.1, head: 1.5, dist: 6, polar: 1.25 }
  return [
    ...life.people.persons.filter((p) => p.visible && p.slot !== her).map((p) => ({ key: `person:${p.slot}`, x: p.x, y: p.y, z: p.z, eye: 1.1, head: 1.55, dist: 5, polar: 1.22 })),
    ...life.pets.pets.map((p) => ({ key: `pet:${p.id}`, x: p.x, y: p.y, z: p.z, eye: 0.3, head: 0.4, dist: 4, polar: 1.1 })),
    ...[...life.robots].map(([id, p]) => ({ key: `vacuum:${id}`, ...p, y: 0, eye: 0.1, head: 0.2, dist: 4.5, polar: 0.95 })),
    ...life.street.walkers.map((p) => ({ key: `walker:${p.id}`, x: p.x, z: p.z, ...street })),
    ...life.street.kids.map((p) => ({ key: `kid:${p.id}`, x: p.x, z: p.z, ...street, y: ground + p.y, eye: 0.7, head: 1 })),
    ...life.street.cars.map((p) => ({ key: `car:${p.id}`, x: p.x, z: p.z, ...street, head: 1.8, dist: 11, polar: 1.15 })),
  ]
}

const levelNow = () => useLayout.getState().levelId ?? ''
const inTour = () => Boolean(useTour.getState().step) || location.hash.startsWith('#tour')

/** Runs the automatic camera; `push` hands it a change, `stop` ends it */
function startAutoCamera() {
  const T = autoCameraTimes
  const dbg = autoCameraDebug
  let life: Life | null = null
  let loading = false
  /** Releases the low interior walls (held while it follows her and in the screen saver) */
  let walls: (() => void) | null = null
  /** The view before the camera first moved; null while the camera is the person's */
  let original: Original | null = null
  let userAt = 0
  let queue: Shot[] = []
  let queuedAt = 0
  /** Changes shown in a row */
  let streak = 0
  const flaps = new Map<string, number[]>()

  // what it shows now: the goal each frame, how to get there, since when, when the camera arrived, what glows then
  let goal: ((now: number) => CameraGoal | null) | null = null
  let ease: (age: number) => CameraEase = () => ({})
  let since = 0
  let arrivedAt = 0
  let glowing: string[] = []
  let follow: Follower | null = null
  /** The person was moving the camera while following, and how far they dragged it aside */
  let adjusting = false
  let aside = 0
  let lastGoal: CameraGoal | null = null
  let nudges = cameraApi.nudges()
  let pans = cameraApi.pans()

  // the screen saver
  let saver = false
  let startedAt = 0
  /** Cuts between still shots (lite mode, reduced motion) instead of moving */
  let cut = false
  const recent: string[] = []
  let near = false
  let length = 0
  let resume: 'her' | 'house' = 'her'
  let herSince = 0
  let swayStep = -1
  /** Where each thing was when it last moved a step, and when (0: not seen moving yet) */
  const steps = new Map<string, { x: number; z: number; at: number }>()

  /** True while it changes the viewed floor itself */
  let ownLevel = false
  const showLevel = (id: string) => {
    if (id === levelNow() || !useLayout.getState().layout?.levels.some((l) => l.id === id)) return
    // taken over first: the camera then keeps the picture over the floor change (scene/camera.ts)
    cameraApi.beginSteer()
    ownLevel = true
    useLayout.getState().setLevel(id)
    ownLevel = false
  }

  const unfollow = () => {
    follow?.stop()
    follow = null
    dbg.following = null
    adjusting = false
    aside = 0
  }
  const remember = () => {
    if (original) return
    const view = cameraApi.view()
    if (view) original = { ...view, levelId: levelNow() }
  }
  /** Shows something else from now on */
  const go = (mode: typeof dbg.mode, next: typeof goal, how: typeof ease = () => ({})) => {
    glow([])
    glowing = []
    dbg.mode = mode
    goal = next
    ease = how
    since = Date.now()
    arrivedAt = 0
    if (mode !== 'shot') streak = 0
    if (saver) {
      const s = useSaver.getState()
      length = (s.minShot + Math.random() * Math.max(0, s.maxShot - s.minShot)) * 1000
      if (cut) length = Math.min(length, STILL_CUT)
    }
  }
  /** Leaves the camera where it is: it is the person's */
  const release = () => {
    unfollow()
    original = null
    go('home', null)
    cameraApi.endSteer()
  }
  const takeOver = () => {
    // any input ends the screen saver by itself (ui/screenSaver.ts); the tour has its own camera
    if (saver || inTour()) return
    release()
    userAt = Date.now()
  }
  const goBack = () => {
    unfollow()
    const o = original
    if (!o || !useLayout.getState().layout?.levels.some((l) => l.id === o.levelId)) return release()
    showLevel(o.levelId)
    go('home', () => o)
  }

  /** Screen saver: the view never stands still; it turns one way while it tilts, comes nearer or farther and shifts in slow waves */
  const drifting = (at: CameraGoal): ((now: number) => CameraGoal) => {
    if (!saver || cut) return () => at
    const way = Math.random() < 0.5 ? -1 : 1
    const start = Date.now()
    return (now) => {
      const s = (now - start) / 1000
      const azimuth = at.azimuth + way * 0.035 * s
      const side = way * 0.8 * Math.sin(s / 8)
      return { ...at, x: at.x + Math.cos(azimuth) * side, z: at.z - Math.sin(azimuth) * side, azimuth, polar: at.polar + 0.108 * Math.sin(s / 9), distance: at.distance * Math.exp(-0.12 * Math.sin(s / 7)) }
    }
  }
  /** Screen saver, following her: she is seldom in the middle, and the angle and distance wander (in steps where it cuts) */
  const swaying = (g: CameraGoal, now: number): CameraGoal => {
    const s = (now - startedAt) / 1000
    // the same waves, read at one point every 8 s when it cuts
    const w = cut ? Math.floor(s / 8) * 23 : s
    const azimuth = g.azimuth + 0.45 * Math.sin(w / 17)
    const side = 0.6 * Math.sin(w / 11)
    return { ...g, x: g.x + Math.cos(azimuth) * side, y: g.y + 0.18 * Math.sin(w / 7), z: g.z - Math.sin(azimuth) * side, azimuth, polar: g.polar - 0.16 + 0.12 * Math.sin(w / 13), distance: g.distance * (1.2 + 0.25 * Math.sin(w / 15)) }
  }

  const show = (shot: Shot, changed: string[]) => {
    const layout = useLayout.getState().layout
    const room = shot.kind === 'room' ? layout?.levels.find((l) => l.id === shot.levelId)?.rooms.find((r) => r.id === shot.roomId) : null
    if (shot.kind === 'room' && !room) return
    if (dbg.mode === 'her' || dbg.mode === 'house') resume = dbg.mode
    unfollow()
    remember()
    const azimuth = cameraApi.view()?.azimuth ?? 0
    let at: CameraGoal
    if (shot.kind === 'item') {
      const it = shot.item
      const { y, dist } = shotOf(it)
      // things on a wall (doors, windows, a TV) from about in front, the rest from the current angle
      const off = Math.atan2(Math.sin(azimuth - it.rot), Math.cos(azimuth - it.rot))
      const from = snapsToWall(it.kind, it.mount) ? it.rot + Math.min(0.7, Math.max(-0.7, off)) : azimuth
      // the same thing changing again in the screen saver is seen a little differently
      if (saver) near = !near
      at = { x: it.x, y, z: it.z, distance: dist * (saver ? (near ? 0.85 : 1.15) : 1), azimuth: from + (saver ? (near ? 0.3 : -0.3) : 0), polar: saver && !near ? 0.85 : 0.95 }
    } else {
      const { target: p, position: q } = cameraApi.framePose([room!], 0.6)
      at = { x: p[0], y: p[1], z: p[2], distance: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), azimuth, polar: 0.85 }
    }
    showLevel(shot.levelId)
    const row = dbg.mode === 'shot' ? streak + 1 : 0
    go('shot', drifting(at), () => ({ cut }))
    streak = row
    glowing = changed
    dbg.moves++
    dbg.skipped = ''
    dbg.last = { kind: shot.kind, id: shot.kind === 'item' ? shot.item.id : shot.roomId, levelId: shot.levelId, why: shot.why, at: Date.now() }
  }
  /** What to show of the waiting changes: several things in one room are the room, else the newest one */
  const pick = (shots: Shot[]): Shot => {
    const layout = useLayout.getState().layout
    const rooms = new Set(
      shots.map((s) => {
        if (s.kind === 'room') return `${s.levelId}/${s.roomId}`
        const lv = layout?.levels.find((l) => l.id === s.levelId)
        return `${s.levelId}/${lv ? (roomAt(lv.rooms, s.item.x, s.item.z)?.id ?? '') : ''}`
      }),
    )
    const items = new Set(shots.map((s) => (s.kind === 'item' ? s.item.id : s.roomId)))
    const last = shots[shots.length - 1]
    if (rooms.size === 1 && items.size > 1) {
      const [levelId, roomId] = [...rooms][0].split('/')
      if (roomId) return { kind: 'room', roomId, levelId, why: last.why }
    }
    return last
  }

  /** Notes where everything is; returns when it last moved a step */
  const track = (key: string, x: number, z: number, now: number) => {
    const s = steps.get(key)
    if (!s) {
      steps.set(key, { x, z, at: 0 })
      return 0
    }
    if (Math.hypot(x - s.x, z - s.z) > STEP) Object.assign(s, { x, z, at: now })
    return s.at
  }
  const followHer = (l: Life) => {
    unfollow()
    remember()
    const her = followed(l.people.persons)
    // wherever she is: another floor may be open
    if (her && !her.climbing && !her.stairs) showLevel(her.levelId)
    const f = l.follower(() => followed(l.people.persons), {
      // on the stairs the view switches to the other floor a third of the way along
      tick: (me) => {
        if (me.stairsTo && me.stairsDone >= 1 / 3) showLevel(me.stairsTo)
      },
    })
    go(
      'her',
      (now) => {
        const g = f.goal(performance.now())
        return g && saver ? swaying(g, now) : g
      },
      (age) => {
        if (!cut) return l.followEase(age)
        // a cut at the start and whenever the swayed view steps on, in between it goes along with her
        const step = Math.floor((Date.now() - startedAt) / 8000)
        const jump = step !== swayStep
        swayStep = step
        return { ...l.followEase(age), cut: jump || age < 100 }
      },
    )
    follow = f
    dbg.following = 'her'
  }
  const followOther = (l: Life, m: Mover) => {
    unfollow()
    remember()
    const who = (): Followed | null => {
      const q = movers(l, followed(l.people.persons)?.slot ?? null).find((o) => o.key === m.key)
      return q ? { x: q.x, y: q.y, z: q.z, eye: q.eye, head: q.head, pose: 'stand', heading: 0, visible: true, stairs: null } : null
    }
    const f = l.follower(who, { dist: m.dist, polar: m.polar })
    go('other', () => f.goal(performance.now()), l.followEase)
    follow = f
    dbg.following = m.key
  }
  /** Screen saver: another part of the house, on any floor; clearly another angle and distance than the last shot, also in the same room */
  const showHouse = () => {
    const all = (useLayout.getState().layout?.levels ?? []).flatMap((lv) => lv.rooms.map((room) => ({ room, lv })))
    // outdoor areas only with something to see on them
    const good = all.filter(({ room, lv }) => !isStreetSurface(room) && (!isOutdoor(room) || lv.items.filter((i) => roomAt(lv.rooms, i.x, i.z)?.id === room.id).length > 2))
    const rooms: { room: Room; lv: Level }[] = good.length ? good : all
    if (!rooms.length) return stopSaver()
    while (recent.length > Math.min(RECENT, rooms.length - 1)) recent.shift()
    const fresh = rooms.filter((r) => !recent.includes(r.room.id))
    // mostly inside: a large garden has many areas
    const inside = fresh.filter((r) => !isOutdoor(r.room))
    const from = inside.length && Math.random() < 0.8 ? inside : fresh
    const { room, lv } = from[Math.floor(Math.random() * from.length)]
    recent.push(room.id)
    unfollow()
    remember()
    near = !near
    const { target: p, position: q } = cameraApi.framePose([room], 0.4)
    const at: CameraGoal = {
      x: p[0] + (Math.random() - 0.5) * 0.25 * room.w,
      y: 0.5,
      z: p[2] + (Math.random() - 0.5) * 0.25 * room.d,
      distance: Math.min(18, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])) * (near ? 0.7 : 1.1),
      azimuth: (cameraApi.view()?.azimuth ?? 0) + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.7),
      polar: near ? 1.05 : 0.75,
    }
    showLevel(lv.id)
    go('house', drifting(at), () => ({ cut, time: 1.1 }))
    dbg.moves++
    dbg.last = { kind: 'room', id: room.id, levelId: lv.id, why: 'house', at: Date.now() }
  }
  /** The shot is over: its length has passed, and the camera has been there for a moment */
  const over = (now: number) => now - since >= length && arrivedAt > 0 && now - arrivedAt >= 2500
  /** Out of sight and not on the way to the stairs */
  const lost = (her: Person | null, now: number) => Boolean(her && !her.visible && !her.climbing && !her.stairs && now - since > 1000)
  /** The screen saver's turn: her while she moves, the house while she is still (or nobody is home), back to either after a change */
  const watch = (l: Life | null, now: number) => {
    const her = l ? followed(l.people.persons) : null
    const herAt = her ? track(`her:${her.slot}`, her.x, her.z, now) : 0
    const still = !her || now - Math.max(herSince, herAt) >= useSaver.getState().still * 1000
    const toHer = () => {
      herSince = now
      if (l) followHer(l)
    }
    if (dbg.mode === 'shot') {
      if (!over(now)) return
      if (l && resume === 'her' && !still) followHer(l)
      else if (her && now - herAt < FRESH) toHer()
      else showHouse()
    } else if (dbg.mode === 'her') {
      if (still) showHouse()
      // on another floor (the plan moved her there), else there is nothing to see
      else if (l && lost(her, now)) {
        if (her?.levelId !== levelNow()) followHer(l)
        else showHouse()
      }
    } else if (her && now - herAt < FRESH && (her.visible || her.levelId !== levelNow())) toHer()
    else if (dbg.mode !== 'house') {
      if (her) toHer()
      else showHouse()
    } else if (over(now)) showHouse()
  }
  /** Following her; with both options on something else that moves while she is still for long */
  const stay = (l: Life, now: number, jump: boolean) => {
    const her = followed(l.people.persons)
    const herAt = her ? track(`her:${her.slot}`, her.x, her.z, now) : 0
    const all = jump ? movers(l, her?.slot ?? null) : []
    const moving = all.filter((m) => now - track(m.key, m.x, m.z, now) < FRESH)
    for (const key of steps.keys()) if (!key.startsWith('her:') && !all.some((m) => m.key === key)) steps.delete(key)
    const next = moving.find((m) => m.key !== dbg.following)
    if (dbg.mode === 'other') {
      const gone = !all.some((m) => m.key === dbg.following)
      if (!jump || (her && now - herAt < FRESH && now - since >= T.other)) followHer(l)
      else if (gone || now - Math.max(since, steps.get(dbg.following ?? '')?.at ?? 0) >= T.rest) {
        if (next) followOther(l, next)
        else followHer(l)
      }
    } else if (dbg.mode === 'her') {
      if (lost(her, now) && her?.levelId !== levelNow()) followHer(l)
      else if (next && now - Math.max(since, herAt) >= T.still) followOther(l, next)
    } else if (her && now >= userAt + T.pause) followHer(l)
  }

  const tick = () => {
    if (document.hidden) {
      queue = []
      return
    }
    const now = Date.now()
    const v = useView.getState()
    const tour = inTour()
    const away = useLayout.getState().mode !== 'view' || v.fps || v.plan || homeFlight.active || tour
    if (v.saver && (away || v.dashboard)) stopSaver()
    const on = useView.getState().saver
    const herOn = v.follow && v.people
    const jump = v.autoCamera || on
    if ((on || herOn) && !life && !loading) {
      loading = true
      void loadLife().then((l) => void (life = l))
    }
    // low interior walls while it follows her; the screen saver keeps them low, or they would go up and down with every shot
    const low = !away && (on || (herOn && !v.dashboard))
    if (low && !walls && life) walls = life.holdWalls()
    else if (!low && walls) {
      walls()
      walls = null
    }
    if (on !== saver) {
      saver = on
      queue = []
      if (on) {
        startedAt = now
        cut = v.lite || matchMedia('(prefers-reduced-motion: reduce)').matches
        recent.length = 0
        resume = 'her'
        remember()
      } else {
        cut = false
        // the input that ended it only woke the screen
        userAt = 0
        if (!away && !v.dashboard) {
          if (herOn && life) followHer(life)
          else goBack()
        }
      }
    }
    if (away || v.dashboard) {
      dbg.skipped = 'busy'
      queue = []
      // the camera belongs to what is open now; behind the Dashboard it goes back to the original view
      if (tour) {
        if (dbg.mode !== 'home') {
          unfollow()
          go('home', null)
          original = null
        }
      } else if (dbg.mode === 'shot' && !away && !herOn) goBack()
      else if (dbg.mode !== 'home' || (away && goal)) release()
      return
    }
    if (!jump) queue = []
    if (queue.length && now - queuedAt >= BURST) {
      const shot = pick(queue)
      // a room shot shows everything that changed in it, an item shot only that item
      const changed = [...new Set(queue.flatMap((s) => (s.kind === 'item' && (shot.kind === 'room' || s.item.id === shot.item.id) ? [s.item.id] : [])))]
      // the same thing again, or right beside what is shown: it only glows
      if (dbg.mode === 'shot' && arrivedAt && shot.kind === 'item' && shot.levelId === levelNow() && lastGoal && Math.hypot(shot.item.x - lastGoal.x, shot.item.z - lastGoal.z) < BESIDE) {
        queue = []
        if (!saver) arrivedAt = now
        glow(changed)
        dbg.last = { kind: 'item', id: shot.item.id, levelId: shot.levelId, why: shot.why, at: now }
        return
      }
      const hold = Math.min(HOLD[1], HOLD[0] * 1.5 ** streak)
      const wait = dbg.mode === 'shot' ? !arrivedAt || now - arrivedAt < hold : saver ? now - startedAt < FADE_OUT : now < userAt + T.pause
      if (!wait) {
        queue = []
        show(shot, changed)
        return
      }
      dbg.skipped = 'waiting'
      // only the newest change while waiting
      queue = queue.slice(-1)
    }
    if (saver) {
      // once the UI has faded (the labels change with the floor); without the people's code it shows the house
      if (now - startedAt >= (life ? FADE_OUT : 4000)) watch(life, now)
    } else if (dbg.mode === 'shot') {
      // a click on the scene (a device's controls) keeps it there a little longer
      if (!jump || (arrivedAt && now - arrivedAt >= T.shot && now >= userAt + T.pause)) {
        if (herOn && life) followHer(life)
        else goBack()
      }
    } else if (herOn && life) stay(life, now, jump)
    // Follow was turned off: the camera stays where it is
    else if (dbg.mode !== 'home') release()
    // back at the original view (which stays remembered until the person moves the camera): nothing moves any more
    else if (goal && arrivedAt && now - arrivedAt > 1500) {
      goal = null
      cameraApi.endSteer()
    }
  }

  let raf = 0
  let last = performance.now()
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const at = performance.now()
    const dt = (at - last) / 1000
    last = at
    const turned = cameraApi.nudges() !== nudges
    const panned = cameraApi.pans() !== pans
    nudges = cameraApi.nudges()
    pans = cameraApi.pans()
    if ((panned || (turned && !follow)) && !saver) return takeOver()
    if (!goal || document.hidden || homeFlight.active) return
    const now = Date.now()
    const g = goal(now)
    if (!g) return
    lastGoal = g
    // turning, tilting and zooming while it follows: only the target moves along, and that is the view afterwards
    if (follow && !saver && cameraApi.userMoving()) {
      const v = cameraApi.view(true)
      const s = cameraApi.steered()
      if (!cameraApi.dragging()) aside = 0
      else if (adjusting && v && s) aside += Math.hypot(v.x - s.x, v.z - s.z)
      adjusting = true
      // dragged aside: they want to look elsewhere
      if (aside > 0.5) return takeOver()
      cameraApi.steer(g, dt, { free: true, time: 0.4 })
      return
    }
    if (adjusting) {
      adjusting = false
      aside = 0
      follow?.adopt()
      return
    }
    const there = cameraApi.steer(g, dt, ease(now - since))
    if (arrivedAt || (!there && now - since < ARRIVE_MAX)) return
    arrivedAt = now
    if (glowing.length) glow(glowing)
  }

  // the person's own input on the scene; panels and buttons do not count (the camera buttons: cameraApi.nudges and pans)
  let down: { x: number; y: number; type: string } | null = null
  const onCanvas = (e: Event) => Boolean((e.target as Element | null)?.closest?.('canvas'))
  const onDown = (e: PointerEvent) => {
    down = onCanvas(e) ? { x: e.clientX, y: e.clientY, type: e.pointerType } : null
    if (down) userAt = Date.now()
  }
  const onMove = (e: PointerEvent) => {
    if (!follow && down && e.buttons && Math.hypot(e.clientX - down.x, e.clientY - down.y) > clickSlop(down.type)) takeOver()
  }
  const onUp = () => void (down = null)
  const onWheel = (e: Event) => {
    if (!follow && onCanvas(e)) takeOver()
  }
  const onKey = () => void (userAt = Date.now())
  const opts = { capture: true, passive: true }
  window.addEventListener('pointerdown', onDown, opts)
  window.addEventListener('pointermove', onMove, opts)
  window.addEventListener('pointerup', onUp, opts)
  window.addEventListener('pointercancel', onUp, opts)
  window.addEventListener('wheel', onWheel, opts)
  window.addEventListener('keydown', onKey, opts)
  // framing requests (a room, the whole home) and floor changes are the person's too
  const unview = useView.subscribe((s, p) => {
    if (s.nonce !== p.nonce) takeOver()
    const switched = s.follow !== p.follow || s.autoCamera !== p.autoCamera
    // switching an option on is not touching the view: it starts at once
    if (switched) userAt = 0
    if (switched || s.saver !== p.saver) window.setTimeout(tick)
  })
  const unlevel = useLayout.subscribe((s, p) => {
    if (s.levelId !== p.levelId && !ownLevel) takeOver()
  })
  const timer = window.setInterval(tick, TICK)
  raf = requestAnimationFrame(frame)

  const push = (shot: Shot) => {
    queue.push(shot)
    if (queue.length === 1) queuedAt = Date.now()
  }
  // HA state changes, mapped to the items they are bound to (any floor), else to the room of their HA area
  const unsub = useHa.subscribe((s, p) => {
    const v = useView.getState()
    if (s.entities === p.entities || !Object.keys(p.entities).length || !(v.autoCamera || v.saver)) return
    const layout = useLayout.getState().layout
    if (!layout) return
    let index: Map<string, { item: Item; levelId: string }> | null = null
    for (const id in s.entities) {
      const a = p.entities[id]
      const b = s.entities[id]
      if (!a || a === b || !worth(id, a, b)) continue
      const now = Date.now()
      const times = [...(flaps.get(id) ?? []).filter((x) => now - x < FLAP_MS), now]
      flaps.set(id, times)
      if (times.length >= FLAPS) {
        dbg.skipped = 'flapping'
        continue
      }
      if (!index) {
        index = new Map()
        for (const lv of layout.levels) for (const it of lv.items) for (const e of bindingsOf(it)) if (!index.has(e)) index.set(e, { item: it, levelId: lv.id })
      }
      const why = `${id}: ${a.state} > ${b.state}`
      const hit = index.get(id)
      if (hit) push({ kind: 'item', ...hit, why })
      else {
        const area = s.registry?.entityArea[id]
        const lv = area ? layout.levels.find((l) => l.rooms.some((r) => r.areaId === area && !isOutdoor(r))) : null
        const room = lv?.rooms.find((r) => r.areaId === area)
        if (lv && room) push({ kind: 'room', roomId: room.id, levelId: lv.id, why })
      }
    }
  })
  const stop = () => {
    unsub()
    unview()
    unlevel()
    window.clearInterval(timer)
    cancelAnimationFrame(raf)
    window.removeEventListener('pointerdown', onDown, opts)
    window.removeEventListener('pointermove', onMove, opts)
    window.removeEventListener('pointerup', onUp, opts)
    window.removeEventListener('pointercancel', onUp, opts)
    window.removeEventListener('wheel', onWheel, opts)
    window.removeEventListener('keydown', onKey, opts)
    release()
    walls?.()
  }
  return { push, stop }
}

export function useAutoCamera() {
  const on = useView((s) => s.autoCamera || s.saver)
  const water = useWaterRunning()
  const camera = useRef<ReturnType<typeof startAutoCamera> | null>(null)
  const lastWater = useRef<Shot | null>(null)
  useEffect(() => {
    const c = startAutoCamera()
    camera.current = c
    return () => {
      camera.current = null
      c.stop()
    }
  }, [])

  // the water meter's flow: a faucet or the shower starting, and the same place again when it stops
  const prev = useRef(water)
  useEffect(() => {
    const was = prev.current
    prev.current = water
    if (!on || was === water) return
    const layout = useLayout.getState().layout
    if (!layout) return
    let shot: Shot | null = null
    if (water === 'none') shot = lastWater.current
    else {
      const why = `water: ${was} > ${water}`
      const pick = (lv: Level): Item | null => {
        if (water === 'shower') return bathSpots(lv)[0]?.item ?? null
        const s = dishSpot(lv) ?? faucetSpots(lv)[0]
        if (!s) return null
        // the sink, counter (built-in sink) or washbasin the spot belongs to
        const near = lv.items.filter((i) => i.kind === 'sink' || i.kind === 'kitchenCounter' || i.kind === 'washbasin')
        return near.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0] ?? null
      }
      const ordered = [...layout.levels].sort((a, b) => (a.id === useLayout.getState().levelId ? -1 : b.id === useLayout.getState().levelId ? 1 : 0))
      for (const lv of ordered) {
        const item = pick(lv)
        if (item) {
          shot = { kind: 'item', item, levelId: lv.id, why }
          break
        }
      }
      lastWater.current = shot
    }
    if (!shot) return
    camera.current?.push({ ...shot, why: `water: ${was} > ${water}` })
  }, [water, on])
}
