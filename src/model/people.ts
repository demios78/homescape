import type { Entities, HaRegistry, HassEntity } from '@/ha/types'
import { bindingsOf, headboardSource, itemLightIds } from './bindings'
import { isActive } from '@/ha/derive'
import { CATALOG, sizeOf } from './catalog'
import { counterSink } from './counter'
import { APERTURE_INSET, besideDoor, doorSides, exteriorSide, frontDoor, inRoom, isOutdoor, isStreetSurface, rectsOf, roomAt } from './geometry'
import { buildPetGrid, findPath, gridRoom, isFree, nearestFree, type PetGrid } from './pets'
import type { Item, ItemKind, Level, Room } from './types'

/*
 * People in the house, following the modes: a person is wherever motion was detected; there are as many people as the household, placed
 * from the sensors. At night they lie in bed; when
 * away they are outside the house.
 *
 * Pure logic (independent of the scene, testable): motion state of the rooms, mode, number of people, each person's target
 * spot and the walking route through the doors. Drawing and walking: scene/People.tsx.
 */

export type Pose = 'stand' | 'sit' | 'lie'
/** What the person is doing: chosen by their spot (activityFor), drawn by scene/humanAnim.ts. */
export type Activity = 'idle' | 'tv' | 'snack' | 'drink' | 'phone' | 'read' | 'type' | 'eat' | 'cook' | 'stir' | 'wash' | 'brush' | 'fridge' | 'fold' | 'sleep' | 'press' | 'browse' | 'gaze'
  // the bathroom routine (the base character, scene/BaseHuman.tsx): undressing into a towel, unwrapping it, showering, soaking
  | 'undress'
  // the undressing played backwards: the towel comes off and the next outfit goes on
  | 'dressOn'
  | 'towelOff'
  // out of the shower or tub: the towel wrapped on again
  | 'towelOn'
  // beside the bed: bending down to step out of her slippers
  | 'slippersOff'
  | 'shower'
  | 'soak'
  // her routines (the routine tour, and life triggers): coffee at the machine, loading a machine, feeding pets, gardening,
  // watering plants, makeup at the mirror, choosing a dress, waving at the door, a phone call, making the bed, yoga, lounging
  | 'coffee'
  | 'load'
  | 'feed'
  | 'garden'
  | 'water'
  | 'makeup'
  | 'choose'
  | 'wave'
  | 'call'
  | 'makeBed'
  | 'yoga'
  | 'lounge'
  // at the pool (in a swimsuit): swimming laps, soaking in the hot tub
  | 'swim'
  | 'hotTub'
export interface Spot {
  x: number
  z: number
  /** Top of the seat or bed (0 when standing) */
  y: number
  /** Backward lean of a seated person's back (radians; upright if absent) */
  lean?: number
  /** Direction the person faces (like an item's rot: local +z forward) */
  rot: number
  pose: Pose
  /** Room they are in; null when outside */
  roomId: string | null
  /** The spot's item (seat, counter, toilet, bed...; none in the middle of a room) */
  use?: ItemKind | 'desk'
  /** What they do there (set at the end of planPeople; 'press' from the start when pressing a device) */
  activity?: Activity
  /** Height the hand reaches to when pressing a device (m) */
  reach?: number
}
export type PeopleMode = 'home' | 'sleep' | 'away'
export interface PeoplePlan {
  mode: PeopleMode
  count: number
  /** Rooms with strong activity: motion or a freshly switched on light (newest first) */
  active: string[]
  /** Rooms whose light has been on for a long time (weak hint) */
  lit: string[]
  /** Rooms with a computer on: someone sits at it (also in active) */
  desk: string[]
  /** Room whose kitchen sink someone is washing dishes at because the faucet runs (also in active) */
  sink: string | null
  spots: Spot[]
  /** The routine tour has nothing for her here yet: she stays where she is (scene/People.tsx) */
  hold?: boolean
  /** The level the spots are on (the routine tour may plan her on another floor than the viewed one; else the viewed one) */
  levelId?: string
}

/** Motion and presence sensors */
const PRESENCE = ['motion', 'occupancy', 'presence']
/** After motion ends the person stays in that room this long (so brief motion does not make them leave at once) */
export const HOLD_MS = 3 * 60_000
/** Sleeping hours (without motion people are in bed at these hours even when night mode is not set) */
const lateNight = (now: number) => {
  const h = new Date(now).getHours()
  return h >= 23 || h < 7
}

/** The sensor's room: the room of the item it is bound to in the plan, else its HA area (if a room is linked to it). */
function sensorRoom(level: Level, registry: HaRegistry | null | undefined, id: string) {
  const it = level.items.find((i) => bindingsOf(i).includes(id))
  if (it) return roomAt(level.rooms, it.x, it.z)?.id
  const area = registry?.entityArea[id]
  return area ? level.rooms.find((r) => r.areaId === area)?.id : undefined
}

/**
 * For this long after a light is switched on it counts as "someone went there" (a fresh hint: it can raise the number of
 * people and gets someone out of bed at night). A light that has been on longer is a weak hint: an idle person goes there
 * while at home, but the count does not rise and sleepers stay in bed (lights left on must not crowd the house).
 */
export const LIGHT_FRESH_MS = 20 * 60_000

export interface RoomSignal {
  roomId: string
  /** Most recent time (now while there is motion; the moment the light came on) */
  at: number
  /** Strong hint: motion or a freshly switched on light */
  strong: boolean
  /** When the activity in the room started (light switched on, motion started): the person moves around the room by it */
  since: number
  /**
   * Position of the most recently switched on lamp: the person takes the seat next to it (a desk lamp: the desk's chair; a
   * floor lamp: the armchair next to it).
   */
  anchor?: { x: number; z: number }
}

/**
 * Activity of the rooms (switching a light on means someone went there, switching it off means they left):
 * - a motion / presence sensor is on, or went off less than HOLD_MS ago (strong); but if the room's light was switched off
 *   after the motion ended, the person has left and the hold is dropped;
 * - the room's light is on (lamps and LEDs bound to items in the plan; lights not in the plan by HA area): strong if it
 *   came on less than LIGHT_FRESH_MS ago, weak if earlier.
 * Newest activity first.
 */
export function roomSignals(level: Level, entities: Entities, registry: HaRegistry | null | undefined, now: number): RoomSignal[] {
  const out = new Map<string, RoomSignal>()
  // Position and time of the most recently switched on lamp in each room (to choose where the person sits)
  const anchors = new Map<string, { at: number; x: number; z: number }>()
  const add = (roomId: string, at: number, strong: boolean, since = at) => {
    if (street.has(roomId)) return
    const cur = out.get(roomId)
    out.set(roomId, { roomId, at: Math.max(cur?.at ?? 0, at), strong: Boolean(cur?.strong) || strong, since: Math.min(cur?.since ?? Infinity, since) })
  }
  const owner = new Map<string, Item>()
  const changedAt = (id: string) => Date.parse(entities[id]?.last_changed ?? '') || 0
  // Lights of the rooms: room -> entities
  const lights = new Map<string, Set<string>>()
  // what a camera or a street lamp sees on a road, sidewalk or parking area is passers-by, not the household
  const street = new Set(level.rooms.filter(isStreetSurface).map((r) => r.id))
  // a parking spot sensor bound to a car sees the car, not a person
  const cars = new Set(level.items.filter((i) => i.kind === 'car').flatMap(bindingsOf))
  const seen = new Set<string>()
  for (const it of level.items) {
    const ids = itemLightIds(it)
    if (!ids.length) continue
    const room = roomAt(level.rooms, it.x, it.z)?.id
    if (!room) continue
    for (const id of ids) {
      seen.add(id)
      if (!owner.has(id)) owner.set(id, it)
      if (!lights.has(room)) lights.set(room, new Set())
      lights.get(room)!.add(id)
    }
  }
  for (const e of Object.values(entities)) {
    if (!e.entity_id.startsWith('light.') || seen.has(e.entity_id)) continue
    const room = sensorRoom(level, registry, e.entity_id)
    if (!room) continue
    if (!lights.has(room)) lights.set(room, new Set())
    lights.get(room)!.add(e.entity_id)
  }
  // When a light was last switched off in the room (if no light is on)
  const lastOff = (room: string) => {
    let t = 0
    for (const id of lights.get(room) ?? []) if (entities[id]?.state === 'off') t = Math.max(t, changedAt(id))
    return t
  }
  for (const [room, ids] of lights) {
    for (const id of ids) {
      const e = entities[id]
      if (e?.state !== 'on') continue
      const at = changedAt(id)
      add(room, at, now - at < LIGHT_FRESH_MS)
      const it = owner.get(id)
      // Ceiling lights (pendant, downlight, ceiling strip) do not point to a particular spot
      if (it && !['pendant', 'downlight', 'ceilingStrip'].includes(it.kind) && at >= (anchors.get(room)?.at ?? -1)) anchors.set(room, { at, x: it.x, z: it.z })
    }
  }
  for (const e of Object.values(entities)) {
    if (!e.entity_id.startsWith('binary_sensor.') || !PRESENCE.includes(String(e.attributes.device_class))) continue
    if (cars.has(e.entity_id) || (e.state !== 'on' && e.state !== 'off')) continue
    const changed = changedAt(e.entity_id)
    if (e.state === 'off' && now - changed > HOLD_MS) continue
    const room = sensorRoom(level, registry, e.entity_id)
    if (!room) continue
    // Switched the light off after the motion ended and left
    if (e.state === 'off' && lastOff(room) >= changed && ![...(lights.get(room) ?? [])].some((id) => entities[id]?.state === 'on')) continue
    add(room, e.state === 'on' ? now : changed, true, changed)
  }
  return [...out.values()].map((s) => ({ ...s, anchor: anchors.get(s.roomId) })).sort((a, b) => b.at - a.at)
}

/** Rooms with strong activity (newest first): motion or a freshly switched on light. */
export const activeRooms = (level: Level, entities: Entities, registry: HaRegistry | null | undefined, now: number) =>
  roomSignals(level, entities, registry, now)
    .filter((s) => s.strong)
    .map((s) => s.roomId)

/** Mode: away (or vacation) outside; night mode, or late at night without any motion, in bed; at home otherwise. */
export function peopleMode(alarm: string | undefined, now: number, anyActive: boolean): PeopleMode {
  if (alarm === 'armed_away' || alarm === 'armed_vacation') return 'away'
  if (alarm === 'armed_night') return 'sleep'
  if (lateNight(now) && !anyActive) return 'sleep'
  return 'home'
}

/* ---------- spots ---------- */

const local = (it: Item, lx: number, lz: number) => ({ x: it.x + lx * Math.cos(it.rot) + lz * Math.sin(it.rot), z: it.z - lx * Math.sin(it.rot) + lz * Math.cos(it.rot) })
const itemsIn = (level: Level, room: Room) => level.items.filter((i) => roomAt(level.rooms, i.x, i.z)?.id === room.id)

/**
 * Seat sizes (kit/furniture.tsx): local z, top of the seat and backward lean of the back. The hips are 6 cm behind the
 * spot; the spot was chosen so the lower legs stay in front of the item and the back rests on the backrest.
 */
const SEAT = {
  armchair: { z: 0.12, y: 0.44, lean: 0.12 },
  chair: { z: 0.02, y: 0.495, lean: 0 },
  gamingChair: { z: 0.02, y: 0.505, lean: 0.12 },
  wickerChair: { z: 0.06, y: 0.51, lean: 0.1 },
  shellChair: { z: 0.04, y: 0.51, lean: 0.06 },
  taskChair: { z: 0.03, y: 0.5, lean: 0.04 },
  wickerWing: { z: 0.08, y: 0.46, lean: 0.12 },
  roundChair: { z: 0.12, y: 0.46, lean: 0.1 },
  wingChair: { z: 0.06, y: 0.47, lean: 0.12 },
}
/** Seat kinds that count as another kind for activities and preferences (a wicker armchair is an armchair) */
const SEAT_USE = { armchair: 'armchair', chair: 'chair', gamingChair: 'gamingChair', wickerChair: 'armchair', wickerWing: 'armchair', roundChair: 'armchair', wingChair: 'armchair', shellChair: 'chair', taskChair: 'chair' } as const

/** Seats: sofa (2-3), loveseat (2), armchair, chair, gaming chair, wicker, shell and task chair. The person faces the item's local +z. */
function seats(level: Level, room: Room): Spot[] {
  const out: Spot[] = []
  for (const it of itemsIn(level, room)) {
    const base = (it.y ?? 0) + 0
    if (it.kind === 'sofa' || it.kind === 'loveseat') {
      // Cushion top 0.49 m, the middle of the cushions (0.595 apart); the person sits on the cushion, leaning back slightly
      const n = it.kind === 'loveseat' ? 2 : (it.len ?? CATALOG.sofa.size[0]) >= 2 ? 3 : 2
      const gap = it.kind === 'loveseat' ? 0.52 : 0.595
      for (let k = 0; k < n; k++) out.push({ ...local(it, (k - (n - 1) / 2) * gap, 0.15), y: base + 0.48, lean: 0.12, rot: it.rot, pose: 'sit', roomId: room.id, use: 'sofa' })
    } else if (it.kind === 'storageBench') {
      // Cushion top 0.55 m, no backrest: one person per 60 cm, sitting near the front edge
      const n = Math.max(1, Math.floor((it.len ?? CATALOG.storageBench.size[0]) / 0.6))
      for (let k = 0; k < n; k++) out.push({ ...local(it, (k - (n - 1) / 2) * 0.6, 0.04), y: base + 0.55, lean: 0, rot: it.rot, pose: 'sit', roomId: room.id, use: 'sofa' })
    } else if (it.kind === 'armchair' || it.kind === 'chair' || it.kind === 'gamingChair' || it.kind === 'wickerChair' || it.kind === 'wickerWing' || it.kind === 'roundChair' || it.kind === 'wingChair' || it.kind === 'shellChair' || it.kind === 'taskChair') {
      const s = SEAT[it.kind]
      out.push({ ...local(it, 0, s.z), y: base + s.y, lean: s.lean, rot: it.rot, pose: 'sit', roomId: room.id, use: SEAT_USE[it.kind] })
    }
  }
  return out
}

/**
 * Watching TV (people sit and watch while the TV is on, and eat and drink something): seats in the room of a TV that is on,
 * facing it (less than 60° off) and at most 6.5 m away, nearest first. Sofas, armchairs and chairs; chairs at a table or a
 * computer do not count.
 */
function tvSeats(level: Level, room: Room, entities: Entities): Spot[] {
  const tvs = itemsIn(level, room).filter((i) => i.kind === 'tv' && tvIsOn(i, entities))
  if (!tvs.length) return []
  const work = itemsIn(level, room).filter((i) => ['desk', 'computer', 'monitor', 'diningTable', 'roundTable'].includes(i.kind))
  return seats(level, room)
    .filter((s) => s.use !== 'gamingChair' && !work.some((w) => Math.hypot(w.x - s.x, w.z - s.z) < 1.2))
    .map((s) => {
      const best = Math.max(
        ...tvs.map((tv) => {
          const dx = tv.x - s.x
          const dz = tv.z - s.z
          const d = Math.hypot(dx, dz) || 1
          return d > 6.5 ? -1 : (Math.sin(s.rot) * dx + Math.cos(s.rot) * dz) / d - d * 0.01
        }),
      )
      return { s, best }
    })
    .filter((c) => c.best > 0.5)
    .sort((a, b) => b.best - a.best)
    .map((c) => c.s)
}

/**
 * Toilet (kit/furniture.tsx > Toilet): the top of the seat ring is 0.43 m, the person sits with their back to the tank,
 * facing forward (local +z); the hips are slightly behind the middle of the bowl (out of the tank). Idle people never go to
 * the toilet (not in seats).
 */
const TOILET = { z: 0.04, y: 0.43 }
function toiletSpots(level: Level, room: Room): Spot[] {
  return itemsIn(level, room)
    .filter((i) => i.kind === 'toilet')
    .map((it) => ({ ...local(it, 0, TOILET.z), y: (it.y ?? 0) + TOILET.y, lean: 0, rot: it.rot, pose: 'sit' as const, roomId: room.id, use: 'toilet' as const }))
}

/**
 * Standing work spots: in front of the counter, sink, stove, washbasin, fridge, washing machine (facing the item). A counter
 * with a built-in sink has two: in front of the sink (dishes, 'sink') and a free part of the counter away from the sink
 * (chopping, 'kitchenCounter').
 */
const WORK = ['kitchenCounter', 'sink', 'stove', 'washbasin', 'fridge', 'washer', 'mirrorCabinet', 'dresser']
function workSpots(level: Level, room: Room): Spot[] {
  const spot = (it: Item, x: number, use: ItemKind): Spot => ({ ...local(it, x, sizeOf(it.kind, it.len)[1] / 2 + 0.38), y: 0, rot: it.rot + Math.PI, pose: 'stand', roomId: room.id, use })
  return itemsIn(level, room)
    .filter((i) => WORK.includes(i.kind))
    .flatMap((it) => {
      const sink = counterSink(level.items, it)
      if (sink == null) return [spot(it, 0, it.kind)]
      const L = sizeOf(it.kind, it.len)[0]
      // Chopping spot: 0.65 m beside the sink (on the counter's longer side); none if closer than 0.25 m to the end, sink only
      const free = sink > 0 ? (sink - 0.65 >= -L / 2 + 0.25 ? sink - 0.65 : null) : sink + 0.65 <= L / 2 - 0.25 ? sink + 0.65 : null
      return free == null ? [spot(it, sink, 'sink')] : [spot(it, sink, 'sink'), spot(it, free, it.kind)]
    })
}

/** Middle of the room (the largest part of a multi-part room) */
function centre(room: Room): Spot {
  const r = rectsOf(room).sort((a, b) => b.w * b.d - a.w * a.d)[0]
  return { x: r.x + r.w / 2, z: r.z + r.d / 2, y: 0, rot: 0, pose: 'stand', roomId: room.id }
}

/** Beds: two spots in a double bed, one in a single; on the back, head at the headboard (local -z). */
function bedSpots(level: Level): Spot[] {
  const out: Spot[] = []
  for (const it of level.items.filter((i) => i.kind === 'bed')) {
    const roomId = roomAt(level.rooms, it.x, it.z)?.id ?? null
    const lx = sizeOf('bed', it.len)[0] >= 1.3 ? [-0.38, 0.38] : [0]
    for (const x of lx) out.push({ ...local(it, x, 0), y: 0.56, rot: it.rot, pose: 'lie', roomId, use: 'bed' })
  }
  return out
}

/** Outside the front door: 1.4 m out on the non-indoor side of the door (empty space, porch or garden), side by side along the wall. */
function outsideSpots(level: Level, n: number): Spot[] {
  const front = frontDoor(level.items, level.rooms)
  const out: Spot[] = []
  if (front) {
    const { door, side } = front
    const p = besideDoor(door, -side, 1.4)
    const fx = Math.sin(door.rot)
    const fz = Math.cos(door.rot)
    // Facing the door: the inside is usually the door's front, the waiting spot behind it; reversed for a door placed from outside (the porch)
    for (let k = 0; k < n; k++) {
      const s = (k - (n - 1) / 2) * 0.7
      out.push({ x: p.x + fz * s, z: p.z - fx * s, y: 0, rot: door.rot + (side > 0 ? 0 : Math.PI), pose: 'stand', roomId: null })
    }
    return out
  }
  // Without a front door, in front of the house (beyond the smallest z)
  const rs = level.rooms.flatMap(rectsOf)
  const minZ = Math.min(...rs.map((r) => r.z))
  const cx = rs.reduce((a, r) => a + r.x + r.w / 2, 0) / Math.max(1, rs.length)
  for (let k = 0; k < n; k++) out.push({ x: cx + (k - (n - 1) / 2) * 0.7, z: minZ - 1.4, y: 0, rot: 0, pose: 'stand', roomId: null })
  return out
}

/**
 * The person's spot in an active room: in a room with a toilet (bathroom, WC) they sit on the toilet; with a lamp just
 * switched on, the nearest seat within 1.6 m of it (desk lamp: the desk's chair, floor lamp: the armchair next to it);
 * else a seat, then in front of the counter / washbasin, else the middle.
 */
function activeSpot(level: Level, room: Room, used: Set<string>, anchor?: { x: number; z: number }, turn = 0, entities?: Entities, noSink = false): Spot {
  const wc = toiletSpots(level, room).find((s) => !used.has(key(s)))
  if (wc) return wc
  // With the TV on, the person in the room sits facing it
  const tv = entities && tvSeats(level, room, entities).find((s) => !used.has(key(s)))
  if (tv) return tv
  const near = anchor && turn === 0 && seatNear(level, room, used, anchor)
  if (near) return near
  // Moves around the room instead of doing just one thing: every WANDER_MS after the activity started they go to the next
  // spot. Work spots first in kitchens and bathrooms, seats first in other rooms.
  const work = workSpots(level, room)
  const pool = (work.length ? [...work, ...seats(level, room), ...browseSpots(level, room)] : [...seats(level, room), ...browseSpots(level, room), ...work]).filter((s) => !used.has(key(s)))
  if (pool.length) {
    const s = pool[turn % pool.length]
    if (!noSink || s.use !== 'sink') return s
    const rest = pool.filter((p) => p.use !== 'sink')
    if (rest.length) return rest[turn % rest.length]
  }
  const c = centre(room)
  let k = 0
  while (used.has(key({ ...c, x: c.x + k * 0.5 }))) k++
  return { ...c, x: c.x + k * 0.5 }
}
const key = (s: { x: number; z: number }) => `${s.x.toFixed(2)},${s.z.toFixed(2)}`

/** Wandering interval in a room: after the activity starts the person moves to another spot this often */
export const WANDER_MS = 90_000

/**
 * Standing spots to linger at while wandering: browse the books at the bookshelf, look out of the window, watch the
 * aquarium. The person faces the item.
 */
const BROWSE: Partial<Record<ItemKind, number>> = { bookshelf: 0.45, window: 0.55, aquarium: 0.5 }
function browseSpots(level: Level, room: Room): Spot[] {
  return itemsIn(level, room)
    .filter((i) => BROWSE[i.kind] != null && (i.kind !== 'window' || exteriorSide(i, level.rooms) > 0))
    .map((it) => ({ ...local(it, 0, sizeOf(it.kind, it.len)[1] / 2 + BROWSE[it.kind]!), y: 0, rot: it.rot + Math.PI, pose: 'stand' as const, roomId: room.id, use: it.kind }))
}

/**
 * Pressing a device by hand, as if the person switched it on (e.g. a TV or a diffuser): if the main entity of a bound
 * item came on within TOUCH_MS, someone walks up to the item and presses its button (nobody gets up when it goes off).
 * Desk lamps and computers are not here: whoever switches them on sits at the desk (desksInUse, seatNear). For ceiling
 * lights (pendant, downlight, strip, ceiling light, fan) they go to the room's wall switch, and not at all without one. At
 * most two devices at a time (the newest). Value: the height the hand reaches to (from the surface if the item stands on
 * one).
 */
export const TOUCH_MS = 30_000
const TOUCH: Partial<Record<ItemKind, number>> = {
  tv: 0.7,
  diffuser: 0.12,
  coffeeMachine: 0.25,
  kettle: 0.2,
  microwave: 0.2,
  airFryer: 0.2,
  washer: 0.8,
  dishwasher: 0.8,
  stove: 0.9,
  oven: 0.9,
  fan: 0.9,
  deskFan: 0.15,
  console: 0.1,
  speaker: 0.2,
  homepod: 0.15,
  soundbar: 0.1,
  humidifier: 0.3,
  airPurifier: 0.75,
  printer: 0.25,
  projector: 0.1,
  fireplace: 0.7,
  floorLamp: 1.0,
  tableLamp: 0.2,
  wallSwitch: 1.2,
  wallLight: 1.4,
  mirrorLight: 1.2,
  petFeeder: 0.2,
  sprinkler: 0.2,
  doorbell: 1.2,
}
/** What some devices get someone to do instead of a plain press: coffee from the machine, loading the dishwasher or
 * washer, feeding the pets at the feeder, gardening by the sprinkler (the doorbell sends someone to the front door) */
const TOUCH_DOING: Partial<Record<ItemKind, Activity>> = { coffeeMachine: 'coffee', dishwasher: 'load', washer: 'load', petFeeder: 'feed', sprinkler: 'garden' }
const CEILING_LIGHTS: ItemKind[] = ['pendant', 'downlight', 'ceilingStrip', 'beamLights', 'ceilingLight', 'ceilingFan', 'trackLight']

/**
 * Standing spot to reach a device from: its front, then its sides, then its back; the first one inside the room and free in
 * the person grid (the front may be blocked when the device is on a cabinet or TV unit), else the free point nearest to
 * its front. The person faces the device.
 */
function standNear(level: Level, room: Room, target: Item, d: number): { x: number; z: number; rot: number } | null {
  const g = personGrid(level)
  const w = sizeOf(target.kind, target.len)[0]
  const face = (p: { x: number; z: number }) => ({ ...p, rot: Math.atan2(target.x - p.x, target.z - p.z) })
  const cands = [local(target, 0, d), local(target, -(w / 2 + 0.38), 0.1), local(target, w / 2 + 0.38, 0.1), local(target, 0, -d)]
  for (const c of cands) if (inRoom(room, c.x, c.z) && isFree(g, c.x, c.z, true)) return face(c)
  const front = cands[0]
  const near = nearestFree(g, front.x, front.z, { room: gridRoom(g, target.x, target.z), max: 1.6, outdoor: true })
  return near && inRoom(room, near.x, near.z) ? face(near) : null
}

export function touchSpots(level: Level, entities: Entities, now: number): Spot[] {
  const events: { it: Item; at: number }[] = []
  for (const it of level.items) {
    if (!it.entityId || (TOUCH[it.kind] == null && !CEILING_LIGHTS.includes(it.kind))) continue
    const e = entities[it.entityId]
    const at = Date.parse(e?.last_changed ?? '') || 0
    // a doorbell counts when it rings (its sensor on, or a new event)
    const rang = it.kind === 'doorbell' && (e?.state === 'on' || it.entityId.startsWith('event.'))
    if (!e || !at || now - at > TOUCH_MS || !(isActive(e) || rang)) continue
    events.push({ it, at })
  }
  const out: Spot[] = []
  for (const { it } of events.sort((a, b) => b.at - a.at)) {
    if (out.length >= 2) break
    // the doorbell: someone opens the front door and waves
    if (it.kind === 'doorbell') {
      const s = routineSpot(level, 'door')
      if (s && !out.some((o) => key(o) === key(s))) out.push(s)
      continue
    }
    const room = roomAt(level.rooms, it.x, it.z)
    if (!room || isStreetSurface(room)) continue
    // Ceiling light: the room's wall switch
    const target = CEILING_LIGHTS.includes(it.kind) ? itemsIn(level, room).find((i) => i.kind === 'wallSwitch') : it
    if (!target) continue
    const d = target.kind === 'wallSwitch' || target.kind === 'wallLight' || target.kind === 'mirrorLight' ? 0.42 : sizeOf(target.kind, target.len)[1] / 2 + 0.4
    const reach = Math.max(0.45, Math.min(1.55, target.y ? target.y + (TOUCH[target.kind] ?? 0.2) : (TOUCH[target.kind] ?? 0.9)))
    const at = standNear(level, room, target, d)
    if (!at) continue
    const s: Spot = { ...at, y: 0, pose: 'stand', roomId: room.id, use: target.kind, activity: TOUCH_DOING[target.kind] ?? 'press', reach }
    if (!out.some((o) => key(o) === key(s))) out.push(s)
  }
  return out
}

/** Nearest free seat within 1.6 m of a spot (the chair of a desk lamp or a computer). */
function seatNear(level: Level, room: Room, used: Set<string>, anchor: { x: number; z: number }) {
  return seats(level, room)
    .filter((s) => !used.has(key(s)))
    .map((s) => ({ s, d: Math.hypot(s.x - anchor.x, s.z - anchor.z) }))
    .filter((c) => c.d < 1.6)
    .sort((a, b) => a.d - b.d)[0]?.s
}

/* ---------- at the computer ---------- */

/** Items that count as computers: tower or laptop, and screens with a Ping sensor bound. */
const COMPUTERS: string[] = ['computer', 'monitor', 'monitorV']
/**
 * A Ping sensor not bound in the plan is recognized as a computer by its name (modem and internet connection do not
 * count). Keywords are data: Turkish and English, then common words in the other supported languages.
 */
const COMPUTER_NAME =
  /bilgisayar|computer|\bpc\b|\bmac\b|imac|macbook|mac ?mini|windows|laptop|desktop|rechner|ordenador|ordinateur|komputer|компьютер|ноутбук|パソコン|컴퓨터|노트북|电脑|कंप्यूटर/i
/** Sensor of the HA Ping integration: whether the device is visible on the network */
const isPing = (e: HassEntity | undefined): e is HassEntity => Boolean(e?.entity_id.startsWith('binary_sensor.') && e.attributes.device_class === 'connectivity')

export interface DeskUse {
  roomId: string
  /** When the computer came on */
  at: number
  /** Position of the computer (if not bound, of the room's screen or desk): the person sits on its chair */
  anchor?: { x: number; z: number }
}

/**
 * Computers that are on (someone sits at a computer that is on). The HA Ping sensor tells it is on (the computer is
 * visible on the network):
 * - bound to a computer or screen in the plan: that item is the spot;
 * - not bound (a sensor whose name says computer, e.g. "Mac", "Windows PC"): the computer, screen or desk of the room in
 *   its HA area;
 * - a computer item without Ping counts as on by its main entity (plug).
 * Two computers on the same desk (Mac and Windows on together) are one person. Newest first.
 */
export function desksInUse(level: Level, entities: Entities, registry: HaRegistry | null | undefined): DeskUse[] {
  const changedAt = (id: string) => Date.parse(entities[id]?.last_changed ?? '') || 0
  const out: DeskUse[] = []
  const seen = new Set<string>()
  for (const it of level.items) {
    if (!COMPUTERS.includes(it.kind)) continue
    const pings = bindingsOf(it).filter((id) => isPing(entities[id]))
    for (const id of pings) seen.add(id)
    const on = pings.length ? pings.filter((id) => entities[id].state === 'on') : it.kind === 'computer' && it.entityId && entities[it.entityId]?.state === 'on' ? [it.entityId] : []
    const roomId = roomAt(level.rooms, it.x, it.z)?.id
    if (on.length && roomId) out.push({ roomId, at: Math.max(...on.map(changedAt)), anchor: { x: it.x, z: it.z } })
  }
  for (const e of Object.values(entities)) {
    if (!isPing(e) || e.state !== 'on' || seen.has(e.entity_id)) continue
    if (!COMPUTER_NAME.test(`${String(e.attributes.friendly_name ?? '')} ${e.entity_id}`)) continue
    const room = level.rooms.find((r) => r.id === sensorRoom(level, registry, e.entity_id))
    if (!room) continue
    const inside = itemsIn(level, room)
    const at = inside.find((i) => COMPUTERS.includes(i.kind)) ?? inside.find((i) => i.kind === 'desk')
    out.push({ roomId: room.id, at: changedAt(e.entity_id), anchor: at && { x: at.x, z: at.z } })
  }
  out.sort((a, b) => b.at - a.at)
  // Same desk: within 1.5 m (or position unknown, same room)
  const same = (p: DeskUse, d: DeskUse) => p.roomId === d.roomId && (!p.anchor || !d.anchor || Math.hypot(p.anchor.x - d.anchor.x, p.anchor.z - d.anchor.z) < 1.5)
  return out.filter((d, k) => !out.slice(0, k).some((p) => same(p, d)))
}

/** At the computer: a free seat near the computer; without a chair, standing in front of the desk, facing it. */
function deskSpot(level: Level, room: Room, used: Set<string>, anchor?: { x: number; z: number }): Spot {
  if (anchor) {
    const seat = seatNear(level, room, used, anchor)
    if (seat) return seat
    const desk = itemsIn(level, room)
      .filter((i) => i.kind === 'desk' && Math.hypot(i.x - anchor.x, i.z - anchor.z) < 1.2)
      .sort((a, b) => Math.hypot(a.x - anchor.x, a.z - anchor.z) - Math.hypot(b.x - anchor.x, b.z - anchor.z))[0]
    if (desk) {
      const s: Spot = { ...local(desk, 0, sizeOf('desk', desk.len)[1] / 2 + 0.38), y: 0, rot: desk.rot + Math.PI, pose: 'stand', roomId: room.id, use: 'desk' }
      if (!used.has(key(s))) return s
    }
  }
  return activeSpot(level, room, used, anchor)
}

/** Idle spots for people in a house without motion: seats in the living room first, then other seats, then room middles. */
function idleSpots(level: Level): Spot[] {
  const living = level.rooms.filter((r) => itemsIn(level, r).some((i) => i.kind === 'sofa' || i.kind === 'tv'))
  const others = level.rooms.filter((r) => !living.includes(r))
  return [...living.flatMap((r) => seats(level, r)), ...others.flatMap((r) => seats(level, r)), ...level.rooms.map(centre)]
}

/* ---------- daily routine of idle people ---------- */

/**
 * Idle people do not sit in one place: a person not tied to a room by motion, light or a computer that is on moves to
 * another spot in the house every ROAM_MS (offset per person). The spot is weighted by the time of day: washbasin and
 * kitchen in the morning, table and counter at meal times, desk and bookshelf during the day, sofa in the evening (more so
 * with the TV on); rooms with a light on (weak hint) three times as often.
 */
export const ROAM_MS = 200_000

/** Repeatable random number per person and turn (0-1) */
const hash01 = (a: number, b: number) => {
  const v = Math.sin(a * 12.9898 + b * 78.233 + 0.5) * 43758.5453
  return v - Math.floor(v)
}

function roamSpots(level: Level, entities: Entities, now: number, lit: string[]): { s: Spot; w: number }[] {
  const d = new Date(now)
  const h = d.getHours() + d.getMinutes() / 60
  const meal = (h >= 7 && h < 9) || (h >= 12 && h < 14) || (h >= 18.5 && h < 21)
  const prep = (h >= 6.5 && h < 8.5) || (h >= 11.5 && h < 13) || (h >= 17.5 && h < 20)
  const wash = (h >= 6 && h < 9.5) || h >= 21.5
  const day = h >= 9 && h < 18
  const out: { s: Spot; w: number }[] = []
  for (const room of level.rooms) {
    if (isOutdoor(room)) continue
    const boost = lit.includes(room.id) ? 3 : 1
    const tv = tvOn(level, room, entities)
    const near = (s: Spot, kinds: ItemKind[], r: number) => itemsIn(level, room).some((i) => kinds.includes(i.kind) && Math.hypot(i.x - s.x, i.z - s.z) < r)
    const add = (s: Spot, w: number) => w > 0 && out.push({ s, w: w * boost })
    for (const s of seats(level, room)) {
      if (s.use === 'sofa' || s.use === 'armchair') add(s, tv ? 4 : 2.5)
      else if (s.use === 'gamingChair') add(s, day ? 2 : 1.2)
      else if (near(s, ['diningTable', 'roundTable'], 1.3)) add(s, meal ? 4 : 0.5)
      else if (near(s, ['desk', 'computer', 'monitor'], 1.4)) add(s, day ? 2.2 : 1)
      else add(s, 1)
    }
    for (const s of workSpots(level, room)) {
      const k = s.use
      add(s, k === 'kitchenCounter' || k === 'stove' || k === 'sink' ? (prep ? 3 : 0.5) : k === 'washbasin' || k === 'mirrorCabinet' ? (wash ? 2.5 : 0.4) : k === 'fridge' ? 0.7 : k === 'washer' ? (day ? 0.6 : 0.2) : 0.6)
    }
    for (const s of browseSpots(level, room)) add(s, s.use === 'bookshelf' ? 1 : 0.8)
    for (const s of toiletSpots(level, room)) add(s, 0.35)
    add(centre(room), 0.25)
  }
  return out
}

/** Current spot of idle person k: the turn (ROAM_MS) is offset per person; a weighted spot that is not taken */
function roamSpot(cands: { s: Spot; w: number }[], used: Set<string>, k: number, now: number, noSink = false): Spot | null {
  // only whoever would be at the sink goes elsewhere, the others keep their spots
  const s = pickRoam(cands, used, k, now)
  return noSink && s?.use === 'sink' ? pickRoam(cands.filter((c) => c.s.use !== 'sink'), used, k, now) : s
}
function pickRoam(cands: { s: Spot; w: number }[], used: Set<string>, k: number, now: number): Spot | null {
  const free = cands.filter((c) => !used.has(key(c.s)))
  if (!free.length) return null
  const slot = Math.floor((now + k * 73_000) / ROAM_MS)
  const total = free.reduce((a, c) => a + c.w, 0)
  let r = hash01(slot, k + 1) * total
  for (const c of free) {
    r -= c.w
    if (r <= 0) return c.s
  }
  return free[free.length - 1].s
}

export interface PeopleInput {
  level: Level
  entities: Entities
  registry?: HaRegistry | null
  /** State of the alarm (alarm_control_panel) */
  alarm?: string
  now: number
  /** Household size (from the settings; default 2) */
  residents: number
  /** The faucets run (the water meter's flow is in the sink range, scene/kit/water.ts > useWaterRunning) */
  faucet?: boolean
  /** Someone just washed at a sink: nobody is sent to one for a while (scene/kit/water.ts > useSinkUse) */
  noSink?: boolean
}

/** Kitchen-like rooms: a sink there is for dishes (a laundry room's utility sink comes after) */
const KITCHEN: ItemKind[] = ['stove', 'oven', 'fridge', 'dishwasher', 'kitchenCounter']

/**
 * Where someone washes dishes while the faucets run: the sink spot (a counter's built-in sink or a sink item) of a kitchen
 * first, else any sink; washbasins do not count.
 */
export function dishSpot(level: Level): Spot | null {
  const rooms = level.rooms.filter((r) => !isOutdoor(r))
  const kitchen = (r: Room) => itemsIn(level, r).some((i) => KITCHEN.includes(i.kind))
  for (const r of [...rooms.filter(kitchen), ...rooms.filter((r) => !kitchen(r))]) {
    const s = workSpots(level, r).find((w) => w.use === 'sink')
    if (s) return s
  }
  return null
}

/** Every faucet on the floor to wash hands at: kitchen sinks (sink items and counters' built-in sinks) and washbasins */
export function faucetSpots(level: Level): Spot[] {
  return level.rooms.filter((r) => !isOutdoor(r)).flatMap((r) => workSpots(level, r).filter((w) => w.use === 'sink' || w.use === 'washbasin'))
}

/**
 * A shower cabin or bathtub and the bathroom routine's spots there: where she undresses (in front of it, facing the room),
 * where she drops the towel (at the shower door, beside the tub) and where she bathes (inside the cabin standing, or sitting
 * in the tub at its end away from the faucet, facing it).
 */
export interface Bath {
  kind: 'shower' | 'tub'
  item: Item
  change: Spot
  towel: Spot
  bathe: Spot
}
export function bathSpots(level: Level): Bath[] {
  const out: Bath[] = []
  for (const it of level.items) {
    if (it.kind !== 'shower' && it.kind !== 'bathtub') continue
    const roomId = roomAt(level.rooms, it.x, it.z)?.id ?? null
    const [w, d] = sizeOf(it.kind, it.len)
    const stand = (lx: number, lz: number, rot: number): Spot => ({ ...local(it, lx, lz), y: 0, rot, pose: 'stand', roomId, use: it.kind })
    if (it.kind === 'shower') {
      out.push({ kind: 'shower', item: it, change: stand(0, d / 2 + 0.6, it.rot), towel: stand(0, d / 2 + 0.3, it.rot + Math.PI), bathe: { ...stand(0, 0, it.rot), activity: 'shower' } })
    } else {
      const sx = w / 2 - 0.38
      out.push({
        kind: 'tub',
        item: it,
        change: stand(0, d / 2 + 0.6, it.rot),
        towel: stand(sx - 0.1, d / 2 + 0.3, it.rot + Math.PI),
        bathe: { ...local(it, sx, 0), y: 0.12, rot: it.rot - Math.PI / 2, pose: 'sit', roomId, use: 'bathtub', activity: 'soak' },
      })
    }
  }
  return out
}

/**
 * Where she changes before bed and after getting up: in front of a wardrobe or dresser in the bed's room (else the
 * nearest one within 6 m, else the middle of the bed's room), facing the room.
 */
/** A bed to sleep in (the routine tour): the first place in the first bed. */
export function tourBed(level: Level): Spot | null {
  const s = bedSpots(level)[0]
  return s ? { ...s, activity: 'sleep' } : null
}

/**
 * A seat to read in (the routine tour): in the room of the tour's bed first (a sofa, then an armchair), else an armchair,
 * then a sofa, then any chair not at a desk or table.
 */
export function readSeat(level: Level): Spot | null {
  const bedRoom = level.rooms.find((r) => r.id === bedSpots(level)[0]?.roomId)
  const near = bedRoom ? seats(level, bedRoom) : []
  const all = level.rooms.flatMap((r) => seats(level, r))
  const s =
    near.find((x) => x.use === 'sofa') ?? near.find((x) => x.use === 'armchair') ?? all.find((x) => x.use === 'armchair') ?? all.find((x) => x.use === 'sofa') ?? all.find((x) => x.use === 'chair')
  return s ? { ...s, activity: 'read' } : null
}


/**
 * Her routines for the routine tour (dev/Tour.tsx): where each one happens on this floor, with the activity she does there,
 * or null when the floor has nothing for it. `now` alternates the two ends of a phone call (every 15 s).
 */
export type RoutineKind =
  | 'brush' | 'makeup' | 'choose' | 'coffee' | 'cook' | 'stir' | 'dishes' | 'eat' | 'drink' | 'load' | 'tv' | 'snack' | 'door' | 'call'
  | 'laundry' | 'fold' | 'water' | 'feed' | 'makeBed' | 'desk' | 'yoga' | 'readBed' | 'garden' | 'lounge' | 'browse' | 'gaze' | 'toilet' | 'press'
export function routineSpot(level: Level, kind: RoutineKind, now = 0): Spot | null {
  const rooms = level.rooms
  const roomOf = (it: Item) => roomAt(rooms, it.x, it.z)
  const of = (...kinds: ItemKind[]) => kinds.flatMap((k) => level.items.filter((i) => i.kind === k && roomOf(i)))
  // standing in front of an item (or beside it when the front is blocked), facing it
  const before = (it: Item, activity: Activity, extra = 0.38, reach?: number): Spot | null => {
    const room = roomOf(it)!
    const at = standNear(level, room, it, sizeOf(it.kind, it.len)[1] / 2 + extra)
    return at ? { ...at, y: 0, pose: 'stand', roomId: room.id, use: it.kind, activity, reach } : null
  }
  const first = (list: Item[], f: (it: Item) => Spot | null) => {
    for (const it of list) {
      const s = f(it)
      if (s) return s
    }
    return null
  }
  const work = (use: ItemKind | 'sink', activity: Activity) => {
    const s = rooms.flatMap((r) => workSpots(level, r)).find((w) => w.use === use)
    return s ? { ...s, activity } : null
  }
  const allSeats = () => rooms.flatMap((r) => seats(level, r).map((s) => ({ s, r })))
  const near = (s: Spot, kinds: ItemKind[], d: number) => level.items.some((i) => kinds.includes(i.kind) && Math.hypot(i.x - s.x, i.z - s.z) < d)
  // a seat facing a TV (on or off), nearest first
  const tvSeat = (activity: Activity) => {
    for (const tv of of('tv')) {
      const room = roomOf(tv)!
      const s = seats(level, room)
        .filter((c) => c.use === 'sofa' || c.use === 'armchair')
        .map((c) => ({ c, d: Math.hypot(tv.x - c.x, tv.z - c.z), f: Math.sin(c.rot) * (tv.x - c.x) + Math.cos(c.rot) * (tv.z - c.z) }))
        .filter((c) => c.d < 6.5 && c.f / c.d > 0.5)
        .sort((a, b) => a.d - b.d)[0]
      if (s) return { ...s.c, activity }
    }
    return null
  }
  switch (kind) {
    case 'brush':
      return work('washbasin', 'brush') ?? work('mirrorCabinet', 'brush')
    case 'makeup':
      return first(of('dresser'), (it) => before(it, 'makeup'))
    case 'choose':
      return first(of('wardrobe', 'wardrobeSingle'), (it) => before(it, 'choose', 0.45))
    case 'coffee':
      return first(of('coffeeMachine'), (it) => before(it, 'coffee', 0.62, 1.0))
    case 'cook':
      return work('kitchenCounter', 'cook')
    case 'stir':
      return work('stove', 'stir')
    case 'dishes':
      return work('sink', 'wash')
    case 'drink':
      return work('fridge', 'drink')
    case 'eat': {
      const s = allSeats().find(({ s }) => s.use === 'chair' && near(s, ['diningTable', 'roundTable'], 1.3))
      return s ? { ...s.s, activity: 'eat' } : null
    }
    case 'desk': {
      const s = allSeats().find(({ s }) => (s.use === 'chair' || s.use === 'gamingChair') && near(s, ['computer', 'monitor', 'monitorV', 'keyboard', 'desk'], 1.4))
      return s ? { ...s.s, activity: 'type' } : null
    }
    case 'tv':
      return tvSeat('tv')
    case 'snack':
      return tvSeat('snack')
    case 'load':
      return first(of('dishwasher', 'washer'), (it) => before(it, 'load', 0.5))
    case 'laundry':
      return first(of('dryer', 'washer'), (it) => before(it, 'fold', 0.42))
    case 'fold':
      return work('dresser', 'fold')
    case 'water': {
      // an indoor plant first
      const plants = of('plant').sort((a, b) => Number(isOutdoor(roomOf(a)!)) - Number(isOutdoor(roomOf(b)!)))
      return first(plants, (it) => before(it, 'water', 0.42))
    }
    case 'feed':
      return first(of('petFeeder', 'petBowl'), (it) => before(it, 'feed', 0.4))
    case 'garden':
      return first([...of('flowerBed'), ...of('sprinkler')], (it) => before(it, 'garden', 0.35))
    case 'makeBed': {
      // beside the bed, near its foot, facing it
      for (const bed of of('bed')) {
        const room = roomOf(bed)!
        const [w] = sizeOf('bed', bed.len)
        for (const sx of [1, -1]) {
          const p = local(bed, sx * (w / 2 + 0.36), 0.35)
          if (inRoom(room, p.x, p.z) && isFree(personGrid(level), p.x, p.z, true)) return { ...p, y: 0, rot: bed.rot - (sx * Math.PI) / 2, pose: 'stand', roomId: room.id, use: 'bed', activity: 'makeBed' }
        }
      }
      return null
    }
    case 'readBed': {
      const s = bedSpots(level)[0]
      return s ? { ...s, lean: 0.9, activity: 'read' } : null
    }
    case 'lounge': {
      // on her back on the sun lounger, the backrest (local -z) propping her up
      const it = of('lounger')[0]
      return it ? { ...local(it, 0, 0), y: 0.42, lean: 0.6, rot: it.rot, pose: 'lie', roomId: roomOf(it)!.id, use: 'lounger', activity: 'lounge' } : null
    }
    case 'yoga': {
      // on a rug with room around her, else the free floor nearest to its middle
      const g = personGrid(level)
      for (const it of of('rug')) {
        const room = roomOf(it)!
        if (isOutdoor(room)) continue
        const p = isFree(g, it.x, it.z, true) ? { x: it.x, z: it.z } : nearestFree(g, it.x, it.z, { room: gridRoom(g, it.x, it.z), max: 1 })
        if (p && inRoom(room, p.x, p.z)) return { ...p, y: 0, rot: it.rot, pose: 'stand', roomId: room.id, use: 'rug', activity: 'yoga' }
      }
      return null
    }
    case 'door': {
      // just inside the front door, facing it (she opens it and waves)
      const f = frontDoor(level.items, rooms)
      if (!f) return null
      const p = besideDoor(f.door, f.side, 0.75)
      const room = roomAt(rooms, p.x, p.z)
      return room ? { ...p, y: 0, rot: f.door.rot + (f.side > 0 ? Math.PI : 0), pose: 'stand', roomId: room.id, use: 'door', activity: 'wave' } : null
    }
    case 'call': {
      // pacing in the living room (the room with a TV, else the largest indoor room): two points 1.8 m apart, 15 s each
      const tv = of('tv')[0]
      const room = (tv && roomOf(tv)) || [...rooms].filter((r) => !isOutdoor(r)).sort((a, b) => b.w * b.d - a.w * a.d)[0]
      if (!room) return null
      const c = centre(room)
      const g = personGrid(level)
      const turn = Math.floor(now / 15_000) % 2
      const ends = [-0.9, 0.9].map((dx) => nearestFree(g, c.x + dx, c.z, { room: gridRoom(g, c.x, c.z), max: 1.2 }))
      const p = ends[turn] ?? ends[1 - turn]
      return p ? { ...p, y: 0, rot: turn ? -Math.PI / 2 : Math.PI / 2, pose: 'stand', roomId: room.id, activity: 'call' } : null
    }
    case 'browse':
    case 'gaze': {
      const want: ItemKind[] = kind === 'browse' ? ['bookshelf'] : ['window', 'aquarium']
      const s = rooms.flatMap((r) => browseSpots(level, r)).find((b) => want.includes(b.use as ItemKind))
      return s ? { ...s, activity: kind } : null
    }
    case 'toilet': {
      const s = rooms.flatMap((r) => toiletSpots(level, r))[0]
      return s ? { ...s, activity: 'phone' } : null
    }
    case 'press':
      return first(of('tv'), (it) => before(it, 'press', 0.42, 0.7))
  }
}

/**
 * Where she changes into a towel on the way to the shower or tub (and back into her clothes after): the first wardrobe or
 * dresser along her route (within 1.2 m of it; a walk-in closet next to the bathroom counts), else just inside the
 * bathroom door she comes through, facing into the bathroom, else in front of the shower or tub.
 */
export function dressingSpot(level: Level, from: { x: number; z: number }, bath: Bath): Spot {
  const path = [{ x: from.x, z: from.z }, ...route(level, from, bath.change)]
  // distance along the path to the point nearest p, and how far p is from the path
  const along = (p: { x: number; z: number }) => {
    let best = { off: Infinity, at: 0 }
    let run = 0
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1]
      const b = path[k]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const u = len ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (len * len))) : 0
      const off = Math.hypot(a.x + (b.x - a.x) * u - p.x, a.z + (b.z - a.z) * u - p.z)
      if (off < best.off) best = { off, at: run + len * u }
      run += len
    }
    return best
  }
  const KINDS: ItemKind[] = ['wardrobe', 'wardrobeSingle', 'dresser']
  const closets = level.items
    .filter((i) => KINDS.includes(i.kind))
    .map((it): Spot => ({ ...local(it, 0, sizeOf(it.kind, it.len)[1] / 2 + 0.45), y: 0, rot: it.rot, pose: 'stand', roomId: roomAt(level.rooms, it.x, it.z)?.id ?? null, use: it.kind }))
    .map((s) => ({ s, ...along(s) }))
    .filter((c) => c.off < 1.2)
    .sort((a, b) => a.at - b.at)
  if (closets.length) return closets[0].s
  // the bathroom door on her way in
  const room = bath.change.roomId
  const doors = level.items
    .filter((i) => i.kind === 'door')
    .map((it) => {
      const { front, back } = doorSides(it, level.rooms)
      const side = front?.id === room ? 1 : back?.id === room ? -1 : 0
      return { it, side }
    })
    .filter((d) => d.side)
    .map(({ it, side }) => {
      const p = besideDoor(it, side, 0.75)
      const door = besideDoor(it, side, 0)
      return { s: { ...p, y: 0, rot: Math.atan2(p.x - door.x, p.z - door.z), pose: 'stand' as const, roomId: room }, ...along(door) }
    })
    .sort((a, b) => a.off - b.off)
  return doors[0]?.s ?? bath.change
}

/**
 * The pool (the first on this floor): where she stands at its edge by the ladder before getting in and after getting out,
 * and her lane: swimming laps along its length, from end to end (world points, `lane` at water level)
 */
export interface PoolSpots {
  item: Item
  edge: Spot
  /** In the water at the ladder */
  ladder: { x: number; z: number }
  /** The two ends of her lane */
  lane: [{ x: number; z: number }, { x: number; z: number }]
}
export function poolSpots(level: Level): PoolSpots | null {
  const it = level.items.find((i) => i.kind === 'pool')
  if (!it) return null
  const w = Math.max(1, it.len ?? 4)
  const d = Math.max(1, it.len2 ?? 2.5)
  const roomId = roomAt(level.rooms, it.x, it.z)?.id ?? null
  // the ladder hangs on the back edge (local -z), 0.7 m in from the right end (kit/outdoor.tsx > Pool)
  const lx = w / 2 - 0.7
  const end = Math.max(0.3, w / 2 - 0.9)
  const lz = Math.min(0.4, d / 2 - 0.5)
  return {
    item: it,
    edge: { ...local(it, lx, -d / 2 - 0.4), y: 0, rot: it.rot, pose: 'stand', roomId, use: 'pool', activity: 'idle' },
    ladder: local(it, lx, -d / 2 + 0.55),
    lane: [local(it, -end, -lz), local(it, end, -lz)],
  }
}
/** The hot tub (the first on this floor): standing beside it (front, local +z) and sitting on its bench inside, facing out */
export function hotTubSpots(level: Level): { item: Item; side: Spot; seat: Spot } | null {
  const it = level.items.find((i) => i.kind === 'hotTub')
  if (!it) return null
  const roomId = roomAt(level.rooms, it.x, it.z)?.id ?? null
  return {
    item: it,
    side: { ...local(it, 0, 1.35), y: 0, rot: it.rot + Math.PI, pose: 'stand', roomId, use: 'hotTub', activity: 'idle' },
    // her back to the far side, the bench under the water (the water at her chest)
    seat: { ...local(it, 0, -0.42), y: 0.42, lean: 0.15, rot: it.rot, pose: 'sit', roomId, use: 'hotTub', activity: 'hotTub' },
  }
}
/** Where she changes for the pool: in front of the wardrobe or dresser nearest to it on this floor, else as for bed */
export function swimChangeSpot(level: Level, near: Spot): Spot {
  const KINDS: ItemKind[] = ['wardrobe', 'wardrobeSingle', 'dresser']
  const all = level.items.filter((i) => KINDS.includes(i.kind) && roomAt(level.rooms, i.x, i.z))
  const it = all.sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0]
  if (!it) return changeSpot(level, near)
  return { ...local(it, 0, sizeOf(it.kind, it.len)[1] / 2 + 0.45), y: 0, rot: it.rot, pose: 'stand', roomId: roomAt(level.rooms, it.x, it.z)?.id ?? null, use: it.kind }
}

export function changeSpot(level: Level, bed: Spot): Spot {
  const KINDS: ItemKind[] = ['wardrobe', 'wardrobeSingle', 'dresser']
  const room = level.rooms.find((r) => r.id === bed.roomId) ?? roomAt(level.rooms, bed.x, bed.z)
  const all = level.items.filter((i) => KINDS.includes(i.kind))
  const mine = room ? all.filter((i) => roomAt(level.rooms, i.x, i.z)?.id === room.id) : []
  const d = (i: Item) => Math.hypot(i.x - bed.x, i.z - bed.z)
  const it = [...(mine.length ? mine : all.filter((i) => d(i) < 6))].sort((a, b) => d(a) - d(b))[0]
  if (it) return { ...local(it, 0, sizeOf(it.kind, it.len)[1] / 2 + 0.45), y: 0, rot: it.rot, pose: 'stand', roomId: roomAt(level.rooms, it.x, it.z)?.id ?? null, use: it.kind }
  return room ? centre(room) : { x: bed.x, z: bed.z + 1, y: 0, rot: 0, pose: 'stand', roomId: bed.roomId }
}

/**
 * The wardrobe someone changes at: the nearest one on their floor (else a dresser there), else on the floors nearest to it;
 * without any, the middle of the room they are in
 */
export function closetSpot(levels: Level[], level: Level, at: { x: number; z: number }): { level: Level; spot: Spot } {
  const e = level.elevation ?? 0
  const floors = [level, ...levels.filter((l) => l.id !== level.id).sort((a, b) => Math.abs((a.elevation ?? 0) - e) - Math.abs((b.elevation ?? 0) - e))]
  const d = (i: Item) => Math.hypot(i.x - at.x, i.z - at.z)
  for (const lv of floors)
    for (const kinds of [['wardrobe', 'wardrobeSingle'], ['dresser']] as ItemKind[][]) {
      const it = lv.items.filter((i) => kinds.includes(i.kind) && roomAt(lv.rooms, i.x, i.z)).sort((a, b) => d(a) - d(b))[0]
      if (it) return { level: lv, spot: { ...local(it, 0, sizeOf(it.kind, it.len)[1] / 2 + 0.45), y: 0, rot: it.rot, pose: 'stand', roomId: roomAt(lv.rooms, it.x, it.z)?.id ?? null, use: it.kind } }
    }
  const room = roomAt(level.rooms, at.x, at.z)
  return { level, spot: room ? centre(room) : { ...at, y: 0, rot: 0, pose: 'stand', roomId: null } }
}

/** Plan of the people: mode, how many, who is where. */
export function planPeople({ level, entities, registry, alarm, now, residents, faucet, noSink }: PeopleInput): PeoplePlan {
  const signals = roomSignals(level, entities, registry, now)
  const anchorOf = new Map(signals.map((s) => [s.roomId, s.anchor]))
  // Someone sits at a computer that is on: strong activity; that room's motion and light are the same person
  const desks = desksInUse(level, entities, registry)
  const desk = [...new Set(desks.map((d) => d.roomId))]
  // The faucet runs: someone washes dishes at the kitchen sink (that room's motion and light are the same person)
  const dishes = faucet ? dishSpot(level) : null
  const sink = dishes?.roomId && !desk.includes(dishes.roomId) ? dishes.roomId : null
  const moved = signals.filter((s) => s.strong && !desk.includes(s.roomId) && s.roomId !== sink).map((s) => s.roomId)
  const active = [...desk, ...(sink ? [sink] : []), ...moved]
  const lit = signals.filter((s) => !s.strong && !desk.includes(s.roomId)).map((s) => s.roomId)
  const mode = peopleMode(alarm, now, active.length > 0)
  // The household is everyone, the realistic woman included: with motion in more rooms than people, the newest rooms get them
  const count = residents
  if (mode === 'away' || !level.rooms.length) return { mode, count, active, lit, desk, sink: null, spots: outsideSpots(level, count) }
  const used = new Set<string>()
  const spots: Spot[] = []
  const take = (s: Spot) => {
    used.add(key(s))
    spots.push(s)
  }
  const roomOf = (id: string) => level.rooms.find((r) => r.id === id)
  // Someone walks to a device that was just switched and presses it (not while asleep). If someone will be in the device's
  // room anyway (motion or light) they go; else an idle person. Rooms with motion and computers in use never stay empty.
  const lived = [...moved, ...(mode === 'sleep' ? [] : lit)]
  const pressIn = new Map<string, Spot>()
  const spare: Spot[] = []
  if (mode === 'home')
    for (const t of touchSpots(level, entities, now)) {
      if (t.roomId && lived.includes(t.roomId) && !pressIn.has(t.roomId)) pressIn.set(t.roomId, t)
      else spare.push(t)
    }
  // Order: computers in use, rooms with strong activity, devices an idle person presses; while at home rooms with a light
  // on (a weak hint does not get anyone out of bed)
  for (const d of desks) {
    if (spots.length >= count) break
    const room = roomOf(d.roomId)
    if (room) take(deskSpot(level, room, used, d.anchor))
  }
  if (sink && dishes && spots.length < count && !used.has(key(dishes))) take({ ...dishes, activity: 'wash' })
  const sinceOf = new Map(signals.map((s) => [s.roomId, s.since]))
  const visit = (id: string) => {
    const room = roomOf(id)
    if (!room) return
    const t = pressIn.get(id)
    if (t && !used.has(key(t))) return take(t)
    // The next spot by the time since the room's activity started (wandering)
    const turn = Math.max(0, Math.floor((now - (sinceOf.get(id) ?? now)) / WANDER_MS))
    take(activeSpot(level, room, used, anchorOf.get(id), turn, entities, noSink))
  }
  for (const id of moved) if (spots.length < count) visit(id)
  for (const t of spare) if (spots.length < count && !used.has(key(t))) take(t)
  // Pressing a device in a room with a light on: the idle person going to that room presses it
  if (mode !== 'sleep') for (const t of pressIn.values()) if (spots.length < count && t.roomId && lit.includes(t.roomId) && !used.has(key(t))) take(t)
  // With the TV on, idle people sit facing it and watch (at home; not while asleep)
  if (mode === 'home')
    for (const room of level.rooms)
      for (const s of tvSeats(level, room, entities)) {
        if (spots.length >= count) break
        if (!used.has(key(s))) take(s)
      }
  // Idle people: at home they move around with the daily routine; beds while asleep
  if (mode !== 'sleep') {
    const cands = roamSpots(level, entities, now, lit)
    for (let k = 0; spots.length < count && k < 8; k++) {
      const s = roamSpot(cands, used, k, now, noSink)
      if (!s) break
      take(s)
    }
  }
  // at night a bed whose headboard light is on: reading in bed, propped up against the headboard
  const reading = (s: Spot): Spot => {
    const bed = level.items.filter((i) => i.kind === 'bed').sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]
    const id = bed && headboardSource(bed)
    return id && isActive(entities[id]) ? { ...s, lean: 0.9, activity: 'read' } : s
  }
  const rest = mode === 'sleep' ? [...bedSpots(level).map(reading), ...idleSpots(level)] : idleSpots(level)
  for (const s of rest) {
    if (spots.length >= count) break
    if (!used.has(key(s))) take(s)
  }
  return { mode, count, active, lit, desk, sink, spots: spots.map((s, k) => ({ ...s, activity: s.activity ?? activityFor(s, k, level, entities, now) })) }
}

/** Whether the TV is on (player or plug; not off, standby or unavailable) */
const tvIsOn = (tv: Item, entities: Entities) => bindingsOf(tv).some((id) => entities[id] && !['off', 'standby', 'unavailable', 'unknown'].includes(entities[id].state))
const tvOn = (level: Level, room: Room, entities: Entities) => itemsIn(level, room).some((i) => i.kind === 'tv' && tvIsOn(i, entities))

/**
 * What the person does at their spot: typing on the desk's chair, eating at the dining table (drinking water now and
 * then), watching on a seat facing a TV that is on (sipping from a mug, snacking from a bowl every 75 s), looking into the
 * fridge or drinking from a glass there, phone or book on a sofa or armchair while the TV is off (changing every 4 minutes
 * by person and time), phone on the toilet, chopping at the counter, stirring at the stove, washing at the sink and the
 * washing machine, brushing teeth at the washbasin and mirror cabinet, folding at the dresser, sleeping in bed; idle in the
 * middle of a room (checking the phone now and then).
 */
export function activityFor(s: Spot, k: number, level: Level, entities: Entities, now: number): Activity {
  if (s.pose === 'lie') return 'sleep'
  const room = level.rooms.find((r) => r.id === s.roomId)
  const near = (kinds: ItemKind[], d: number) => Boolean(room) && itemsIn(level, room!).some((i) => kinds.includes(i.kind) && Math.hypot(i.x - s.x, i.z - s.z) < d)
  const slot = Math.floor(now / 240_000) + k
  // Eating and drinking change more often (75 s; offset per person)
  const tick = Math.floor((now + k * 37_000) / 75_000)
  switch (s.use) {
    case 'toilet':
      return 'phone'
    case 'kitchenCounter':
      return 'cook'
    case 'stove':
      return 'stir'
    case 'sink':
    case 'washer':
      return 'wash'
    case 'washbasin':
    case 'mirrorCabinet':
      return 'brush'
    case 'fridge':
      // takes something from the fridge and drinks it standing
      return slot % 2 ? 'drink' : 'fridge'
    case 'dresser':
      return 'fold'
    case 'bookshelf':
      return 'browse'
    case 'window':
    case 'aquarium':
      return 'gaze'
    case 'desk':
    case 'gamingChair':
      return 'type'
    case 'chair':
      if (near(['computer', 'monitor', 'monitorV', 'keyboard'], 1.4)) return 'type'
      if (near(['diningTable', 'roundTable'], 1.3)) return tick % 3 === 2 ? 'drink' : 'eat'
      if (room && tvSeats(level, room, entities).some((t) => key(t) === key(s))) return tick % 3 === 1 ? 'snack' : 'tv'
      return slot % 2 ? 'read' : 'phone'
    case 'sofa':
    case 'armchair':
      // while watching TV, snacks from a bowl and sips from a mug now and then (in the tv pose)
      if (room && tvOn(level, room, entities)) return tick % 3 === 1 ? 'snack' : 'tv'
      return slot % 2 ? 'read' : 'phone'
  }
  return slot % 3 === 0 ? 'phone' : 'idle'
}

/* ---------- walking route ---------- */

interface Edge {
  a: string
  b: string
  pa: { x: number; z: number }
  pb: { x: number; z: number }
}

/**
 * Node of the room route: an indoor room or the outside ('out'). Outdoor rooms (porch, terrace, garden) count as outside
 * (the same split as geometry.ts > exteriorSide); otherwise a house with a porch in front had no route to the waiting spot
 * outside.
 */
const node = (r: Room | undefined) => (r && !isOutdoor(r) ? r.id : 'out')

/** Doors connect two rooms (a room and the outside for a front door); the passage points are 45 cm in front of the door on both sides. */
function doorEdges(level: Level): Edge[] {
  const out: Edge[] = []
  for (const d of level.items.filter((i) => i.kind === 'door')) {
    const { front, back } = doorSides(d, level.rooms)
    const a = node(front)
    const b = node(back)
    if (!front || a === b) continue
    const fx = Math.sin(d.rot)
    const fz = Math.cos(d.rot)
    const pa = { x: d.x + fx * 0.3, z: d.z + fz * 0.3 }
    const pb = { x: d.x - fx * (APERTURE_INSET + 0.45), z: d.z - fz * (APERTURE_INSET + 0.45) }
    out.push({ a, b, pa, pb })
  }
  return out
}

/** Walkable grid for people (rebuilt when the level's plan changes; pedestrians on the street use it too) */
const grids = new WeakMap<Level, PetGrid>()
export function personGrid(level: Level) {
  let g = grids.get(level)
  if (!g) grids.set(level, (g = buildPetGrid(level, 'person')))
  return g
}

/**
 * Walking route, so people do not walk through items and walls: A* on the grid as for pets (model/pets.ts; walls are only
 * crossed through door openings, large items are passed with an 18 cm margin, the front door leads to the garden); the
 * last point is the exact target (in front of the seat). Without a path on the grid (the target is outside the plan: the
 * waiting spot outside) the room route through the doors.
 */
export function route(level: Level, from: { x: number; z: number }, to: Spot) {
  const end = { x: to.x, z: to.z }
  if (level.rooms.length) {
    const g = personGrid(level)
    const inside = roomAt(level.rooms, to.x, to.z)
    const path = inside ? findPath(g, from, end, true) : null
    if (path?.length) {
      // Exactly to the target if it is free; if it falls inside an item (e.g. a diffuser on a TV unit) they stop at the
      // nearest free point instead of stepping into the item
      if (isFree(g, end.x, end.z, true)) path[path.length - 1] = end
      return path
    }
  }
  return doorRoute(level, from, to)
}

/** Stairs a person is on: the stairs item (it stands on the lower level) and the two levels it joins */
export interface Climb {
  item: Item
  lower: string
  upper: string
}
/** A point of a route; reaching one with `at` puts the walker on that level and on (or off) the stairs */
export interface WayPoint {
  x: number
  z: number
  at?: { level: string; climb: Climb | null }
}
/** How far in front of each end of the stairs a person steps on or off (m) */
const STAIR_OUT = 0.35
/** Stairs half length (kit/outdoor.tsx > Stairs: 3.2 m) */
const STAIR_HALF = 1.6
/** A point on the stairs' axis at local z (the lower end is +z) */
function stairPoint(it: Item, lz: number) {
  return { x: it.x + Math.sin(it.rot) * lz, z: it.z + Math.cos(it.rot) * lz }
}
/** Height of a point above the stairs' lower level (0 at the lower end, `floor` at the upper end; clamped beyond them) */
export function stairRise(it: Item, x: number, z: number, floor: number) {
  const lz = (x - it.x) * Math.sin(it.rot) + (z - it.z) * Math.cos(it.rot)
  return Math.max(0, Math.min(1, (STAIR_HALF - lz) / (STAIR_HALF * 2))) * floor
}
/** The stairs' middle point (for a camera waiting for someone to appear on them) */
export const stairMiddle = (it: Item) => stairPoint(it, 0)

/**
 * Route across floors: on the start level to the stairs (the lower end going up, the landing at the top going down), along
 * the steps, then on the next level, one floor at a time, and finally to the target on its level. The stairs stand on the
 * lower level; the nearest to where the person is is used. Without stairs between two levels the person changes level
 * where they stand (as before there were stairs routes).
 */
export function routeAcross(levels: Level[], fromLevel: string, from: { x: number; z: number }, toLevel: string, to: Spot): WayPoint[] {
  const goal = levels.find((l) => l.id === toLevel)
  if (!goal) return []
  let cur = levels.find((l) => l.id === fromLevel)
  if (!cur || cur.id === goal.id) return route(goal, from, to)
  const out: WayPoint[] = []
  let pos = from
  for (let guard = 0; cur && cur.id !== goal.id && guard < 8; guard++) {
    const e: number = cur.elevation ?? 0
    const up = (goal.elevation ?? 0) > e
    const next: Level | undefined = levels.find((l) => (l.elevation ?? 0) === e + (up ? 1 : -1))
    if (!next) break
    const lower: Level = up ? cur : next
    const upper = up ? next : cur
    const enter = up ? STAIR_HALF + STAIR_OUT : -STAIR_HALF - STAIR_OUT
    const stairs = lower.items
      .filter((i) => i.kind === 'stairs')
      .sort((a, b) => Math.hypot(stairPoint(a, enter).x - pos.x, stairPoint(a, enter).z - pos.z) - Math.hypot(stairPoint(b, enter).x - pos.x, stairPoint(b, enter).z - pos.z))[0]
    if (!stairs) break
    const climb: Climb = { item: stairs, lower: lower.id, upper: upper.id }
    const [a, b, c, d] = (up ? [STAIR_HALF + STAIR_OUT, STAIR_HALF, -STAIR_HALF, -STAIR_HALF - STAIR_OUT] : [-STAIR_HALF - STAIR_OUT, -STAIR_HALF, STAIR_HALF, STAIR_HALF + STAIR_OUT]).map((lz) => stairPoint(stairs, lz))
    const leg: WayPoint[] = route(cur, pos, { x: a.x, z: a.z, y: 0, rot: 0, pose: 'stand', roomId: roomAt(cur.rooms, a.x, a.z)?.id ?? null })
    leg[leg.length - 1] = { ...a, at: { level: lower.id, climb } }
    out.push(...leg, b, c, { ...d, at: { level: next.id, climb: null } })
    pos = d
    cur = next
  }
  // no stairs to the target's level: changes level where they are
  if (cur?.id !== goal.id) out.push({ ...pos, at: { level: goal.id, climb: null } })
  out.push(...route(goal, pos, to))
  return out
}

function doorRoute(level: Level, from: { x: number; z: number }, to: Spot) {
  const start = node(roomAt(level.rooms, from.x, from.z))
  const goal = node(level.rooms.find((r) => r.id === to.roomId))
  const end = { x: to.x, z: to.z }
  if (start === goal) return [end]
  const edges = doorEdges(level)
  const prev = new Map<string, { node: string; e: Edge; fwd: boolean }>()
  const queue = [start]
  const seen = new Set([start])
  while (queue.length) {
    const n = queue.shift()!
    if (n === goal) break
    for (const e of edges) {
      const fwd = e.a === n
      const next = fwd ? e.b : e.b === n ? e.a : null
      if (!next || seen.has(next)) continue
      seen.add(next)
      prev.set(next, { node: n, e, fwd })
      queue.push(next)
    }
  }
  if (!prev.has(goal)) return [end]
  const pts: { x: number; z: number }[] = [end]
  for (let n = goal; n !== start; ) {
    const p = prev.get(n)!
    pts.unshift(p.fwd ? p.e.pb : p.e.pa)
    pts.unshift(p.fwd ? p.e.pa : p.e.pb)
    n = p.node
  }
  return pts
}
