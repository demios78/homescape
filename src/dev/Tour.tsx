import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { openDemoHome } from '@/demo/demoHomes'
import { useHa } from '@/ha/store'
import { bindingsOf } from '@/model/bindings'
import { frontDoor, roomAt } from '@/model/geometry'
import { useLayout } from '@/model/layoutStore'
import { bathSpots, faucetSpots, hotTubSpots, poolSpots, readSeat, routineSpot, type Activity, type Pose, type RoutineKind } from '@/model/people'
import type { Item, ItemKind, Level } from '@/model/types'
import { ONE_PIECE, type Outfit } from '@/scene/baseOutfits'
import { cameraApi, isRevealing, MODEST_OUTFIT, WOMAN_OUTFITS, useView, type WomanOutfit } from '@/scene/camera'
import { peopleDebug } from '@/scene/People'
import type { BufferGeometry } from 'three'
import { nearbyMeshes } from '@/dev/sceneProbe'
import type { SightJob, SightResult } from '@/dev/sightWorker'
import { isRoutine, useTour, type TourStep } from '@/scene/tour'

/**
 * Routine tour (development): #tour?outfit=<id> in the address bar opens the sample home with the realistic woman alone. A
 * click on a routine plays it (she finishes what she is doing, then goes straight to it in what she wears; in family friendly
 * mode she dresses first when that does not suit it; the tour switches to the floor it happens on) and she keeps at it;
 * "Play all" runs every routine in turn. The panel also picks her day outfit and nightwear and can keep her centered on
 * screen. People.tsx reads the step (scene/tour.ts) instead of HA; the devices a routine needs (the TV, the
 * coffee machine, the front door...) are switched in the sample home's demo layer only.
 */
type Routine = TourStep
const GROUPS: { name: string; items: { step: Routine; label: string }[] }[] = [
  {
    name: 'Morning and evening',
    items: [
      { step: 'brush', label: 'Teeth and skincare' },
      { step: 'makeup', label: 'Hair and makeup' },
      { step: 'choose', label: 'Choosing an outfit' },
      { step: 'wash', label: 'Washing hands' },
      { step: 'sleep', label: 'Sleeping in bed' },
    ],
  },
  {
    name: 'Kitchen',
    items: [
      { step: 'coffee', label: 'Making coffee' },
      { step: 'cook', label: 'Cooking: chopping' },
      { step: 'stir', label: 'Cooking: stirring' },
      { step: 'eat', label: 'Eating at the table' },
      { step: 'load', label: 'Loading the dishwasher' },
      { step: 'dishes', label: 'Washing dishes' },
      { step: 'drink', label: 'A drink at the fridge' },
    ],
  },
  {
    name: 'Living room',
    items: [
      { step: 'tv', label: 'Watching TV' },
      { step: 'snack', label: 'TV with snacks' },
      { step: 'press', label: 'Turning on the TV' },
      { step: 'door', label: 'Answering the door' },
      { step: 'call', label: 'On the phone, pacing' },
      { step: 'read', label: 'Sitting and reading' },
      { step: 'browse', label: 'At the bookshelf' },
      { step: 'gaze', label: 'Looking out the window' },
    ],
  },
  {
    name: 'Chores',
    items: [
      { step: 'laundry', label: 'Folding laundry at the dryer' },
      { step: 'fold', label: 'Folding at the dresser' },
      { step: 'water', label: 'Watering plants' },
      { step: 'feed', label: 'Feeding the pets' },
      { step: 'makeBed', label: 'Making the bed' },
    ],
  },
  {
    name: 'Personal',
    items: [
      { step: 'desk', label: 'Working at the desk' },
      { step: 'yoga', label: 'Yoga' },
      { step: 'readBed', label: 'Reading in bed' },
      { step: 'soak', label: 'A long soak with candles' },
      { step: 'tub', label: 'Bath' },
      { step: 'shower', label: 'Shower' },
      { step: 'toilet', label: 'Toilet' },
    ],
  },
  {
    name: 'Outside',
    items: [{ step: 'garden', label: 'Gardening' }],
  },
  {
    name: 'Pool',
    items: [
      { step: 'lounge', label: 'Lounging by the pool' },
      { step: 'swim', label: 'Swimming laps' },
      { step: 'hotTub', label: 'Soaking in the hot tub' },
    ],
  },
]
const ROUTINES = GROUPS.flatMap((g) => g.items)
const NIGHTWEAR: { k: Outfit | null; label: string }[] = [
  { k: null, label: 'Each night' },
  { k: 'chemise', label: 'Chemise' },
  { k: 'nightgown', label: 'Nightgown' },
  { k: 'pajamas', label: 'Pajamas' },
]
const SWIMSUIT: { k: Outfit | null; label: string }[] = [
  { k: null, label: 'Each time' },
  { k: 'bikini', label: 'Polka dot' },
  { k: 'onePiece', label: 'One piece' },
  { k: 'strapless', label: 'Bandeau' },
  { k: 'knitBikini', label: 'Crochet' },
  { k: 'swimSet', label: 'Rash guard' },
]
/** Her outfits by kind (the tour's outfit picker) */
const EXERCISE: WomanOutfit[] = ['w-sportBrown', 'w-tennisDress', 'w-yogaBlue']
const SWIM: WomanOutfit[] = ['w-bikini', 'w-onePiece', 'w-strapless', 'w-knitBikini', 'w-swimSet']
const DRESSES = WOMAN_OUTFITS.filter((o) => (ONE_PIECE.includes(o.slice(2) as Outfit) || o === 'w-bodycon' || o === 'w-denimDress') && !EXERCISE.includes(o) && !SWIM.includes(o))
const OUTFIT_GROUPS: { name: string; list: WomanOutfit[] }[] = [
  { name: 'Everyday', list: WOMAN_OUTFITS.filter((o) => !DRESSES.includes(o) && !EXERCISE.includes(o) && !SWIM.includes(o)) },
  { name: 'Dresses', list: DRESSES },
  { name: 'Exercise', list: EXERCISE },
  { name: 'Swimwear', list: SWIM },
]
/** How long each routine shows in "Play all" once she is at it (s), and the most a step may take */
const HOLD = (s: TourStep) => (s === 'swim' ? 16 : s === 'sleep' || s === 'readBed' || s === 'tub' || s === 'soak' || s === 'shower' || s === 'read' || s === 'lounge' || s === 'hotTub' ? 12 : 10)
const MAX_STEP = 100
/** The most she may take finishing what she was doing before the tour switches to the next routine's floor (s) */
const SWITCH_MAX = 40
const FOLLOW_KEY = 'homescape-tour-follow'
const WALLS_KEY = 'homescape-tour-walls'
const MIN_KEY = 'homescape-tour-min'
const OPEN_KEY = 'homescape-tour-groups'
/** Camera distance while following her: she fills a third to a half of the screen's height */
const CLOSE = 4.6
/** Following her: a level camera (polar angle), at about her chest height by pose, aimed at her head for the sight test */
const LEVEL = Math.PI / 2
const EYE: Record<Pose, number> = { stand: 1.2, sit: 0.9, lie: 0.75 }
const HEAD: Record<Pose, number> = { stand: 1.55, sit: 1.15, lie: 0.65 }
/** How often the sight test runs (ms) and its clockwise step (degrees) */
const SIGHT_MS = 2000
const SIGHT_STEP = 15
/** Distances tried when no angle sees her head from the usual one */
const NEARER = [CLOSE, 3.2, 2.2, 1.5]

/** Every routine in turn ("Play all"): from one straight to the next (People.tsx decides what she wears between them) */
const ALL: TourStep[] = ROUTINES.map((r) => r.step)

/** What she does once she is at a routine's spot (the tour moves on after she has been at it for a while) */
const DOING: Record<RoutineKind, Activity> = {
  brush: 'brush', makeup: 'makeup', choose: 'choose', coffee: 'coffee', cook: 'cook', stir: 'stir', dishes: 'wash', drink: 'drink', eat: 'eat',
  load: 'load', tv: 'tv', snack: 'snack', door: 'wave', call: 'call', laundry: 'fold', fold: 'fold', water: 'water', feed: 'feed',
  makeBed: 'makeBed', desk: 'type', yoga: 'yoga', readBed: 'read', garden: 'garden', lounge: 'lounge', browse: 'browse', gaze: 'gaze',
  toilet: 'phone', press: 'press',
}

/** Whether this floor has what the step needs */
function hasStep(level: Level, step: TourStep): boolean {
  if (isRoutine(step)) return routineSpot(level, step) != null
  if (step === 'sleep') return routineSpot(level, 'readBed') != null
  if (step === 'read') return readSeat(level) != null
  if (step === 'wash') return faucetSpots(level).length > 0
  if (step === 'swim') return poolSpots(level) != null
  if (step === 'hotTub') return hotTubSpots(level) != null
  const kind = step === 'shower' ? 'shower' : 'tub'
  return bathSpots(level).some((b) => b.kind === kind)
}

/** The floor a step happens on: the open one when it has what the step needs, else the first that does */
function levelFor(step: TourStep): string | null {
  const { layout, levelId } = useLayout.getState()
  const levels = layout?.levels ?? []
  const open = levels.find((l) => l.id === levelId)
  if (open && hasStep(open, step)) return open.id
  return levels.find((l) => hasStep(l, step))?.id ?? null
}

/** The sample home's devices a routine switches (demo layer only): what to turn on while she is at it */
const DEVICE: Partial<Record<TourStep, ItemKind[]>> = {
  hotTub: ['hotTub'],
  swim: ['pool'],
  tv: ['tv'],
  snack: ['tv'],
  coffee: ['coffeeMachine'],
  load: ['dishwasher', 'washer'],
  laundry: ['dryer'],
  garden: ['sprinkler'],
}

const outfitOf = (): WomanOutfit => {
  const id = new URLSearchParams(location.hash.split('?')[1] ?? '').get('outfit')
  const o = `w-${id}` as WomanOutfit
  return WOMAN_OUTFITS.includes(o) ? o : 'w-faire'
}
interface Hook {
  setMode: (m: string) => void
  focusRoom: (id: string) => void
  select: (s: null) => void
  call: (domain: string, service: string, data: Record<string, unknown>) => Promise<boolean>
  setEntity: (e: Record<string, unknown>) => unknown
}
const hook = () => (window as unknown as { __homescape?: Hook }).__homescape

/** Switches the devices of a routine on (or back off) in the demo layer; returns how to undo it */
function switchDevices(step: TourStep): () => void {
  const level = useLayout.getState().layout?.levels.find((l) => l.id === useLayout.getState().levelId)
  const h = hook()
  if (!level || !h) return () => {}
  const entities = useHa.getState().entities
  const undo: (() => void)[] = []
  const spot = isRoutine(step) ? routineSpot(level, step) : step === 'hotTub' ? hotTubSpots(level)?.side : step === 'swim' ? poolSpots(level)?.edge : null
  const turn = (id: string, on: boolean) => {
    const [domain] = id.split('.')
    void h.call(domain === 'media_player' || domain === 'switch' || domain === 'light' || domain === 'valve' || domain === 'fan' ? domain : 'homeassistant', on ? 'turn_on' : 'turn_off', { entity_id: id })
  }
  // the nearest bound item of those kinds, switched on unless it already is
  const kinds = DEVICE[step]
  if (kinds && spot) {
    const it = level.items
      .filter((i) => kinds.includes(i.kind) && bindingsOf(i).length)
      .sort((a, b) => Math.hypot(a.x - spot.x, a.z - spot.z) - Math.hypot(b.x - spot.x, b.z - spot.z))[0]
    const id = it && bindingsOf(it)[0]
    const e = id ? entities[id] : undefined
    if (id && e && ['off', 'idle', 'standby', 'closed'].includes(e.state)) {
      turn(id, true)
      undo.push(() => turn(id, false))
    }
  }
  // the front door opens while she waves (its door sensor, in the demo layer)
  if (step === 'door') {
    const door: Item | undefined = frontDoor(level.items, level.rooms)?.door
    const id = door && bindingsOf(door).find((b) => b.startsWith('binary_sensor.') || b.startsWith('cover.'))
    const e = id ? entities[id] : undefined
    if (id && e && id.startsWith('binary_sensor.')) {
      h.setEntity({ ...e, state: 'on' })
      undo.push(() => h.setEntity({ ...useHa.getState().entities[id], state: 'off' }))
    }
  }
  // the headboard light for reading in bed
  if (step === 'readBed' && spot) {
    const bed = level.items.find((i) => i.kind === 'bed' && roomAt(level.rooms, i.x, i.z)?.id === spot.roomId)
    const id = bed && bindingsOf(bed).find((b) => b.startsWith('light.'))
    if (id && entities[id]?.state === 'off') {
      turn(id, true)
      undo.push(() => turn(id, false))
    }
  }
  return () => undo.forEach((u) => u())
}

export default function Tour() {
  const [ready, setReady] = useState(false)
  const [queue, setQueue] = useState<{ steps: TourStep[]; at: number; all: boolean; run: number }>({ steps: ALL, at: 0, all: true, run: 0 })
  // family friendly: a revealing outfit in the address gives way to the modest one
  const [outfit, setOutfit] = useState(() => (useView.getState().family && isRevealing(outfitOf()) ? MODEST_OUTFIT : outfitOf()))
  const [follow, setFollow] = useState(() => localStorage.getItem(FOLLOW_KEY) !== '0')
  // minimized to its title row (starts that way on phones)
  const [min, setMin] = useState(() => {
    const v = localStorage.getItem(MIN_KEY)
    return v ? v === '1' : window.innerWidth < 640
  })
  useEffect(() => localStorage.setItem(MIN_KEY, min ? '1' : '0'), [min])
  // open groups (routine groups by name, the outfit picker as 'Outfit')
  const [open, setOpen] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '') as string[]
    } catch {
      return ['Morning and evening']
    }
  })
  useEffect(() => localStorage.setItem(OPEN_KEY, JSON.stringify(open)), [open])
  const toggle = (g: string) => setOpen((o) => (o.includes(g) ? o.filter((x) => x !== g) : [...o, g]))
  const setStep = useTour((s) => s.setStep)
  const night = useTour((s) => s.night)
  const setNight = useTour((s) => s.setNight)
  const swimsuit = useTour((s) => s.swimsuit)
  const setSwimsuit = useTour((s) => s.setSwimsuit)
  const slippers = useTour((s) => s.slippers)
  const setSlippers = useTour((s) => s.setSlippers)
  const family = useView((s) => s.family)
  // the night dress she actually wears (family friendly turns a revealing pick into pajamas, scene/People.tsx)
  const nightWorn = family && night && isRevealing(night) ? 'pajamas' : night

  // the sample home upstairs (bedrooms and bathrooms), her alone, view mode
  useEffect(() => {
    let off = false
    void (async () => {
      await openDemoHome('american')
      if (off) return
      useLayout.getState().setLevel('us-lvl-1')
      const v = useView.getState()
      v.setPeople(true)
      v.setResidents(1)
      hook()?.setMode('view')
      hook()?.select(null)
      setReady(true)
    })()
    return () => {
      off = true
      setStep(null)
    }
  }, [setStep])

  // her outfit and the address
  useEffect(() => {
    useView.getState().setOutfit(0, outfit)
    history.replaceState(null, '', `#tour?outfit=${outfit.slice(2)}`)
  }, [outfit])

  // the camera: centered on her, or framing the room she is in
  const room = useRef<string | null>(null)
  useEffect(() => {
    localStorage.setItem(FOLLOW_KEY, follow ? '1' : '0')
    if (!ready) return
    room.current = null
    // following: a level view of her front, eased; when furniture hides her head the camera swings clockwise to the first
    // angle that shows it, and back to her front once that is clear. Meanwhile the interior walls are low so walls do not
    // hide her (the setting comes back when following stops; it is kept in storage, so a reload while following restores it)
    if (follow) {
      if (!localStorage.getItem(WALLS_KEY)) localStorage.setItem(WALLS_KEY, useView.getState().innerWalls)
      useView.getState().setInnerWalls('low')
    }
    let raf = 0
    let last = performance.now()
    let checked = 0
    // the sight test runs in a worker; its answer (the first clear spot) is taken when it comes
    let asked = 0
    // geometries the worker already has (each is sent once)
    const sent = new WeakSet<BufferGeometry>()
    const answers = new Map<number, { offset: number; dist: number }[]>()
    const worker = follow ? new Worker(new URL('./sightWorker.ts', import.meta.url), { type: 'module' }) : null
    if (worker) worker.onmessage = (e: MessageEvent<SightResult>) => {
      const spots = answers.get(e.data.id)
      answers.delete(e.data.id)
      const best = spots && e.data.clear >= 0 ? spots[e.data.clear] : null
      // not while the person is moving the camera (their view wins)
      if (best && !cameraApi.userMoving()) ({ offset, dist } = best)
    }
    // the view of her: level from her front at CLOSE until the person turns, tilts or zooms the camera; then their angle
    // relative to her heading (radians), their polar angle and distance (turning following off and on resets it)
    const base = { turn: 0, polar: LEVEL, dist: CLOSE }
    let moving = false
    // the sight test's answer: a further clockwise turn from that view (degrees) and the distance
    let offset = 0
    let dist = CLOSE
    const track = () => {
      raf = requestAnimationFrame(track)
      const me = peopleDebug.persons[0]
      if (!me) return
      const now = performance.now()
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      // on the stairs her feet are above or below the viewed floor
      const eye = EYE[me.pose] + me.y
      // she is centered between this panel and the right panel
      const panel = document.getElementById('tour-panel')?.getBoundingClientRect()
      const leftPx = panel && panel.height > 80 ? panel.right : 0
      // off the viewed floor (hurrying to the stairs): the camera waits at the stairs she will appear on
      if (!me.visible) {
        if (me.stairs) cameraApi.glideTarget(me.stairs.x, me.stairs.y, me.stairs.z, leftPx)
        return
      }
      // the person moving the camera: only the target follows her; once they let go, their view becomes the baseline
      if (cameraApi.userMoving()) {
        moving = true
        cameraApi.glideTarget(me.x, eye, me.z, leftPx)
        return
      }
      if (moving) {
        moving = false
        const o = cameraApi.orbit()
        if (o) {
          const turn = me.heading - o.azimuth
          base.turn = Math.atan2(Math.sin(turn), Math.cos(turn))
          base.polar = o.polar
          base.dist = o.distance
          offset = 0
          dist = o.distance
          checked = 0
        }
      }
      // every two seconds: the smallest clockwise turn from her front that sees her head (the glide eases to it)
      if (now - checked > SIGHT_MS) {
        checked = now
        const head: [number, number, number] = [me.x, HEAD[me.pose] + me.y, me.z]
        // the lines from each camera spot to her head, best first: clockwise from her front, then nearer (in a small room
        // no angle may clear the furniture from afar); the worker tests them and answers with the first clear one
        const spots: { offset: number; dist: number }[] = []
        const lines: number[] = []
        // at the chosen distance and tilt (the camera's height from the polar angle), then the nearer ones
        const far = Math.max(base.dist, CLOSE)
        for (const d of [base.dist, ...NEARER.filter((n) => n < base.dist - 0.3)]) {
          // from where the camera really is: shifted sideways along its right vector (cos a, 0, -sin a) by the focal offset
          const side = cameraApi.glideSide(d, leftPx)
          const flat = d * Math.sin(base.polar)
          const y = eye + d * Math.cos(base.polar)
          for (let o = 0; o < 360; o += SIGHT_STEP) {
            const a = me.heading - base.turn - (o * Math.PI) / 180
            spots.push({ offset: o, dist: d })
            lines.push(me.x + Math.sin(a) * flat + Math.cos(a) * side, y, me.z + Math.cos(a) * flat - Math.sin(a) * side, ...head)
          }
        }
        // only meshes near the lines can block them: within the farthest camera spot (its distance and sideways shift)
        const { geos, meshes } = nearbyMeshes(head, Math.hypot(far, cameraApi.glideSide(far, leftPx)) + 0.5, sent)
        const job: SightJob = { id: ++asked, geos, meshes, lines: new Float32Array(lines), near: 0.3 }
        answers.set(job.id, spots)
        worker?.postMessage(job, [meshes.buffer, job.lines.buffer, ...geos.map((g) => g.tris.buffer)])
      }
      cameraApi.glide(me.x, eye, me.z, me.heading - base.turn - (offset * Math.PI) / 180, base.polar, dist, dt, leftPx)
    }
    const id = follow
      ? (track(), 0)
      : window.setInterval(() => {
          const me = peopleDebug.persons[0]
          if (me?.roomId && me.roomId !== room.current) {
            room.current = me.roomId
            hook()?.focusRoom(me.roomId)
          }
        }, 500)
    return () => {
      cancelAnimationFrame(raf)
      worker?.terminate()
      cameraApi.endGlide()
      window.clearInterval(id)
      const was = localStorage.getItem(WALLS_KEY)
      if (follow && was) {
        useView.getState().setInnerWalls(was === 'low' ? 'low' : 'full')
        localStorage.removeItem(WALLS_KEY)
      }
    }
  }, [follow, ready])

  // steps: each moves on once she has been at it for a while (or took too long); the last one keeps going
  const step = queue.steps[queue.at]
  const [sub, setSub] = useState('')
  useEffect(() => {
    if (!ready || !step) return
    // the floor the routine happens on: once she has finished what she was doing (out of the bath or the pool, dressed when
    // family friendly mode wants it) and is on her feet, at the latest after SWITCH_MAX, her spot moves there and she walks
    // over by the stairs; the view follows when she is a third of the way along them (people.ts > routeAcross)
    const lvl = levelFor(step)
    setStep(step)
    // yoga in an exercise outfit (her own outfit back afterwards)
    const own = useView.getState().outfits[0]
    if (step === 'yoga' && !EXERCISE.includes(own as WomanOutfit)) useView.getState().setOutfit(0, 'w-yogaBlue')
    const start = performance.now()
    let held = 0
    let undo: (() => void) | null = null
    const id = window.setInterval(() => {
      const me = peopleDebug.persons[0]
      const r = peopleDebug.routine
      const now = performance.now()
      const T = useTour.getState()
      if (lvl && lvl !== useLayout.getState().levelId) {
        if (T.floor !== lvl && ((!r?.stage && me?.pose === 'stand') || now - start > SWITCH_MAX * 1000)) T.setFloor(lvl)
        // (without stairs on her way: once she is on that floor; stuck: after twice SWITCH_MAX)
        const along = me && ((me.stairsTo === lvl && me.stairsDone >= 1 / 3) || (me.levelId === lvl && !me.climbing))
        if (T.floor === lvl && (along || now - start > SWITCH_MAX * 2000)) useLayout.getState().setLevel(lvl)
      } else if (lvl && T.floor !== lvl) T.setFloor(lvl)
      const at = !me || !r ? false
        : step === 'sleep' ? me.pose === 'lie' && me.activity === 'sleep' && (!nightWorn || r.outfit === nightWorn)
        : step === 'tub' || step === 'soak' || step === 'shower' ? r.stage === 'bathe' && r.bath === (step === 'soak' ? 'tub' : step) && !me.walking
        : step === 'wash' ? r.stage === 'wash' && me.activity === 'wash'
        : step === 'read' ? me.activity === 'read' && !me.walking
        : step === 'swim' ? r.stage === 'swim'
        : step === 'hotTub' ? r.stage === 'tubIn' && me.pose === 'sit'
        : step === 'choose' ? me.activity === 'choose' && !me.walking && !!r.chosen
        : me.activity === DOING[step] && (!me.walking || step === 'call')
      // the devices come on once she gets there
      if (at && !undo) undo = switchDevices(step)
      setSub(r?.stage ? r.stage : me?.walking ? 'walking' : '')
      if (!at) held = 0
      else if (!held) held = now
      const last = queue.at >= queue.steps.length - 1
      const done = (held && now - held > HOLD(step) * 1000) || now - start > MAX_STEP * 1000
      if (done && !last) setQueue((q) => (q.run === queue.run ? { ...q, at: q.at + 1 } : q))
    }, 400)
    return () => {
      window.clearInterval(id)
      undo?.()
      if (step === 'yoga' && useView.getState().outfits[0] !== own) useView.getState().setOutfit(0, own)
    }
  }, [ready, step, queue.at, queue.run, queue.steps.length, nightWorn, setStep])

  // the outfit she changed into at the wardrobe becomes the panel's choice (and the address's)
  useEffect(() => {
    if (step !== 'choose') return
    return useView.subscribe((s) => {
      const o = s.outfits[0] as WomanOutfit
      if (WOMAN_OUTFITS.includes(o)) setOutfit(o)
    })
  }, [step])

  const play = (steps: TourStep[], all: boolean) => setQueue((q) => ({ steps, at: 0, all, run: q.run + 1 }))
  const current: Routine | null = step ?? null
  const SUB: Record<string, string> = {
    walking: 'walking there',
    bedChange: 'changing for bed',
    bedDress: 'changing for bed',
    wakeChange: 'getting dressed',
    wakeDress: 'getting dressed',
    chooseChange: 'changing outfits',
    chooseDress: 'changing outfits',
    change: 'into a towel',
    towel: 'to the water',
    bathe: '',
    dry: 'towel on',
    bathDress: 'getting dressed',
    bedSlippers: 'slippers off',
    bedSit: 'into bed',
    bedLie: 'into bed',
    wash: '',
    swimChange: 'into a swimsuit',
    swimDress: 'into a swimsuit',
    swim: '',
    tubIn: '',
    swimDry: 'towel on',
    swimOut: 'out of the water',
    swimHome: 'getting dressed',
  }
  const btn = (on: boolean) => `min-h-8 truncate rounded-lg px-2 text-[12px] font-semibold ${on ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`
  // revealing options while family friendly is on: dimmed, disabled, with a note
  const off = (o: string | null) => family && !!o && isRevealing(o)
  const dim = (o: string | null) => (off(o) ? 'cursor-not-allowed opacity-35' : '')
  const note = (o: string | null, label: string) => (off(o) ? `${label} (unavailable in family friendly mode)` : label)
  const head = (g: string, extra?: string) => {
    const isOpen = open.includes(g)
    return (
      <button type="button" aria-expanded={isOpen} onClick={() => toggle(g)} className="flex min-h-7 items-center gap-1 rounded-md px-1 text-left text-[11.5px] font-semibold text-ink-3 hover:text-ink" id={`tour-group-${g.replace(/\W+/g, '-').toLowerCase()}`}>
        {isOpen ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
        <span className="truncate">{g}</span>
        {extra && <span className="ml-auto shrink-0 truncate font-medium text-ink-3">{extra}</span>}
      </button>
    )
  }
  return (
    <div className={`glass fixed bottom-20 left-3 z-40 grid max-h-[calc(100dvh-7rem)] w-[300px] max-w-[calc(100vw-1.5rem)] gap-2 overflow-y-auto rounded-2xl ${min ? 'p-1.5' : 'p-3'}`} id="tour-panel">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          id="tour-min"
          aria-expanded={!min}
          title={min ? 'Show the tour panel' : 'Minimize the tour panel'}
          aria-label={min ? 'Show the tour panel' : 'Minimize the tour panel'}
          onClick={() => setMin(!min)}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 text-left text-[13px] font-semibold text-ink"
        >
          {min ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
          <span className="truncate">{min ? `Tour: ${ROUTINES.find((r) => r.step === current)?.label ?? 'idle'}` : 'Routine tour'}</span>
        </button>
        {!min && (
          <button type="button" className={btn(queue.all)} onClick={() => play(ALL, true)} id="tour-all" title="Every routine in turn">
            Play all
          </button>
        )}
      </div>
      {!min && (
        <>
          {GROUPS.map((g) => {
            const playing = g.items.find((r) => r.step === current)
            return (
              <div key={g.name} className="grid gap-1">
                {head(g.name, playing && !open.includes(g.name) ? playing.label : undefined)}
                {open.includes(g.name) &&
                  g.items.map((r) => {
                    const on = current === r.step
                    const note = on ? SUB[sub] ?? '' : ''
                    return (
                      <button
                        key={r.step}
                        type="button"
                        id={`tour-step-${r.step}`}
                        aria-pressed={on}
                        className={`flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[12.5px] font-semibold ${on ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`}
                        onClick={() => play([r.step], false)}
                      >
                        <span className="truncate">{r.label}</span>
                        {note && <span className="shrink-0 text-[11px] font-medium opacity-80">{note}</span>}
                      </button>
                    )
                  })}
              </div>
            )
          })}
          <div className="grid gap-1">
            {head('Outfit', outfit.slice(2))}
            {open.includes('Outfit') && (
              <div className="grid max-h-56 gap-1.5 overflow-y-auto">
                {OUTFIT_GROUPS.map((og) => (
                  <div key={og.name} className="grid gap-1">
                    <span className="px-1 text-[11px] font-medium text-ink-3">{og.name}</span>
                    <div className="grid grid-cols-3 gap-1">
                      {og.list.map((o) => (
                        <button key={o} type="button" id={`tour-${o}`} className={`${btn(o === outfit)} ${dim(o)}`} disabled={family && isRevealing(o)} onClick={() => setOutfit(o)} title={note(o, o.slice(2))}>
                          {o.slice(2)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-1">
            {head('Nightwear', NIGHTWEAR.find((n) => n.k === night)?.label)}
            {open.includes('Nightwear') && (
              <div className="grid grid-cols-4 gap-1">
                {NIGHTWEAR.map((n) => (
                  <button key={n.label} type="button" id={`tour-night-${n.k ?? 'auto'}`} className={`${btn(night === n.k)} ${dim(n.k)}`} disabled={family && !!n.k && isRevealing(n.k)} onClick={() => setNight(n.k)} title={note(n.k, n.label)}>
                    {n.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-1">
            {head('Swimsuit', SWIMSUIT.find((n) => n.k === swimsuit)?.label)}
            {open.includes('Swimsuit') && (
              <div className="grid grid-cols-3 gap-1">
                {SWIMSUIT.map((n) => (
                  <button key={n.label} type="button" id={`tour-swim-${n.k ?? 'auto'}`} className={`${btn(swimsuit === n.k)} ${dim(n.k)}`} disabled={family && !!n.k && isRevealing(n.k)} onClick={() => setSwimsuit(n.k)} title={note(n.k, n.label)}>
                    {n.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-semibold text-ink-2">
            Slippers with nightwear
            <input type="checkbox" id="tour-slippers" checked={slippers} onChange={(e) => setSlippers(e.target.checked)} className="size-4 accent-[var(--color-brand,#3346c4)]" />
          </label>
          <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-semibold text-ink-2">
            Family friendly
            <input type="checkbox" id="tour-family" checked={family} onChange={(e) => (useView.getState().setFamily(e.target.checked), e.target.checked && isRevealing(outfit) && setOutfit(MODEST_OUTFIT))} className="size-4 accent-[var(--color-brand,#3346c4)]" />
          </label>
          {family && <p className="px-1 text-[11px] leading-relaxed text-ink-3">Revealing outfits are unavailable; she changes behind a pixelated block.</p>}
          <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-semibold text-ink-2">
            Keep her centered
            <input type="checkbox" id="tour-follow" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="size-4 accent-[var(--color-brand,#3346c4)]" />
          </label>
        </>
      )}
    </div>
  )
}
