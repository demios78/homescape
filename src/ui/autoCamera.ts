import { useEffect, useRef } from 'react'
import { deviceClass, domainOf } from '@/ha/derive'
import { useHa } from '@/ha/store'
import type { HassEntity } from '@/ha/types'
import { bindingsOf } from '@/model/bindings'
import { CATALOG, sizeOf } from '@/model/catalog'
import { isOutdoor, roomAt } from '@/model/geometry'
import { FLOOR_H, useLayout } from '@/model/layoutStore'
import { bathSpots, dishSpot, faucetSpots } from '@/model/people'
import { CEILING, snapsToWall } from '@/model/rules'
import type { Item, Level } from '@/model/types'
import { cameraApi, clickSlop, homeFlight, useView } from '@/scene/camera'
import type { Followed } from '@/scene/follow'
import { useWaterRunning } from '@/scene/kit/water'
import { useTour } from '@/scene/tour'
import { followed, followStairs, ownLevel, showLevel } from './personFollow'

/*
 * Auto camera (useView.autoCamera, the eye button in the tool column): when something in the home changes, the camera turns,
 * pans and zooms to it: a light or switch, a door or window opening or closing, a lock, a cover, the TV, the vacuum starting
 * or docking, the faucet or shower running or stopping (the water meter's flow), an alarm or a leak. Seen from in front for
 * things on a wall (doors, windows, a TV), from the current angle otherwise; several things at once in one room frame the
 * room. Changes on another floor switch to that floor. Motion sensors are left out (they change all the time).
 *
 * It stays on a change for 15 s and returns to the original view (the one before it first moved, floor included); a newer
 * change meanwhile is shown next, and the return is still to the original view. After two minutes without a change it
 * follows the realistic woman (else person 1) around the house; when she has been still for two minutes, something else that
 * moves (other people, pets, the robot vacuum, street life) until she moves again. The person moving the camera takes over:
 * their view becomes the original one. It waits 10 s after they touch the scene, and is off in Edit, the walk, the plan
 * view, the routine tour and behind the Dashboard.
 */

/** Domains whose state changes are worth a look */
const DOMAINS = ['light', 'switch', 'fan', 'cover', 'lock', 'media_player', 'climate', 'vacuum', 'lawn_mower', 'valve', 'humidifier', 'water_heater', 'input_boolean', 'siren', 'alarm_control_panel']
/** binary_sensor device classes worth a look (doors and windows, safety); motion and presence are too frequent */
const SENSORS = ['door', 'window', 'opening', 'garage_door', 'moisture', 'smoke', 'gas', 'carbon_monoxide', 'safety', 'problem', 'tamper']
/** How long the camera stays at least on one thing before the next (ms) */
const DWELL = 3500
/**
 * Times in ms (tests shorten them): the wait after the person touched the view, how long a change is shown, the quiet time
 * before following someone, how long she is still before something else is followed, the least time on that, and how long
 * it may be still before the next.
 */
export const autoCameraTimes = { pause: 10_000, shot: 15_000, idle: 120_000, still: 120_000, other: 15_000, rest: 20_000 }
/** How often the camera decides what to show (ms); moving this far (m) counts as moving, for this long (ms) */
const TICK = 250
const STEP = 0.25
const FRESH = 2000
/** Changes arriving within this window are taken together (a scene turning on several lights) */
const BURST = 450

type Shot = { kind: 'item'; item: Item; levelId: string; why: string } | { kind: 'room'; roomId: string; levelId: string; why: string }

/** The view to return to */
type Original = NonNullable<ReturnType<typeof cameraApi.view>> & { levelId: string }
/** Something that moves: where it is now, and how to look at it */
type Mover = { key: string; x: number; y: number; z: number; eye: number; head: number; dist: number; polar: number }

/** Test hook (window.__homescape.autoCamera): what the camera shows (the original view, a change, her, another mover) and the last move */
export const autoCameraDebug = { mode: 'home' as 'home' | 'shot' | 'her' | 'other', following: null as string | null, moves: 0, last: null as null | { kind: string; id: string; levelId: string; why: string; at: number }, skipped: '' }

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

/** Where the things that move are (three code, loaded when the auto camera is on) */
const loadLife = () => Promise.all([import('@/scene/follow'), import('@/scene/People'), import('@/scene/petsDebug'), import('@/scene/streetPlan')]).then(([f, people, pets, street]) => ({ startFollow: f.startFollow, people: people.peopleDebug, pets: pets.petsDebug, robots: pets.robotsDebug, street: street.streetDebug }))
type Life = Awaited<ReturnType<typeof loadLife>>

/** Everything that can be followed instead of her, the most interesting first */
function movers(life: Life, her: number | null): Mover[] {
  const L = useLayout.getState()
  const ground = -(L.layout?.levels.find((l) => l.id === L.levelId)?.elevation ?? 0) * FLOOR_H
  const street = { y: ground, eye: 1.1, head: 1.5, dist: 6, polar: 1.25 }
  return [
    ...life.people.persons.filter((p) => p.visible && p.slot !== her).map((p) => ({ key: `person:${p.slot}`, x: p.x, y: p.y, z: p.z, eye: 1.1, head: 1.55, dist: 5, polar: 1.3 })),
    ...life.pets.pets.map((p) => ({ key: `pet:${p.id}`, x: p.x, y: p.y, z: p.z, eye: 0.3, head: 0.4, dist: 4, polar: 1.1 })),
    ...[...life.robots].map(([id, p]) => ({ key: `vacuum:${id}`, ...p, y: 0, eye: 0.1, head: 0.2, dist: 4.5, polar: 0.95 })),
    ...life.street.walkers.map((p) => ({ key: `walker:${p.id}`, x: p.x, z: p.z, ...street })),
    ...life.street.kids.map((p) => ({ key: `kid:${p.id}`, x: p.x, z: p.z, ...street, y: ground + p.y, eye: 0.7, head: 1 })),
    ...life.street.cars.map((p) => ({ key: `car:${p.id}`, x: p.x, z: p.z, ...street, head: 1.8, dist: 11, polar: 1.15 })),
  ]
}

export function useAutoCamera() {
  const on = useView((s) => s.autoCamera)
  const water = useWaterRunning()
  const queue = useRef<Shot[]>([])
  const kick = useRef<() => void>(() => {})
  const lastWater = useRef<Shot | null>(null)

  useEffect(() => {
    if (!on) return
    const T = autoCameraTimes
    const dbg = autoCameraDebug
    let off = false
    let life: Life | null = null
    void loadLife().then((l) => {
      if (!off) life = l
    })
    /** The view before the camera first moved; null while the camera is the person's */
    let original: Original | null = null
    let userAt = 0
    let movedAt = 0
    let queuedAt = 0
    /** The last change or touch: the quiet time counts from here */
    let quietAt = Date.now()
    /** When the current mode (or the mover followed) started */
    let since = 0
    let aimTimer = 0
    let nudges = cameraApi.nudges()
    let stop: (() => void) | null = null
    let following: string | null = null
    /** Where each thing was when it last moved a step, and when (0: not seen moving yet) */
    const steps = new Map<string, { x: number; z: number; at: number }>()

    const unfollow = () => {
      stop?.()
      stop = null
      following = dbg.following = null
    }
    const setMode = (mode: typeof dbg.mode) => {
      dbg.mode = mode
      since = Date.now()
      const hold = mode === 'shot' || mode === 'other'
      if (useView.getState().autoHold !== hold) useView.setState({ autoHold: hold })
    }
    /** The camera is the person's again: whatever they look at becomes the original view */
    const release = () => {
      window.clearTimeout(aimTimer)
      unfollow()
      original = null
      if (dbg.mode !== 'home') setMode('home')
    }
    const takeOver = () => {
      release()
      userAt = quietAt = Date.now()
    }
    const remember = () => {
      if (original) return
      const view = cameraApi.view()
      if (view) original = { ...view, levelId: useLayout.getState().levelId ?? '' }
    }
    /** Moves the camera on a floor: the floor's meshes (and the framing that comes with it) move first */
    const onLevel = (levelId: string, go: () => void) => {
      window.clearTimeout(aimTimer)
      if (useLayout.getState().levelId === levelId) return go()
      showLevel(levelId)
      aimTimer = window.setTimeout(go, 120)
    }
    const goBack = () => {
      unfollow()
      setMode('home')
      const o = original
      // the original view stays remembered until the person moves the camera: a change during the way back returns there too
      if (o && useLayout.getState().layout?.levels.some((l) => l.id === o.levelId)) onLevel(o.levelId, () => cameraApi.restore(o))
    }

    // the person's own input on the scene; panels and buttons do not count (the camera buttons: cameraApi.nudges)
    let down: { x: number; y: number; type: string } | null = null
    const onCanvas = (e: Event) => Boolean((e.target as Element | null)?.closest?.('canvas'))
    const onDown = (e: PointerEvent) => {
      down = onCanvas(e) ? { x: e.clientX, y: e.clientY, type: e.pointerType } : null
      if (down) userAt = Date.now()
    }
    const onMove = (e: PointerEvent) => {
      if (down && e.buttons && Math.hypot(e.clientX - down.x, e.clientY - down.y) > clickSlop(down.type)) takeOver()
    }
    const onUp = () => void (down = null)
    const onWheel = (e: Event) => {
      if (onCanvas(e)) takeOver()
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
    })
    const unlevel = useLayout.subscribe((s, p) => {
      if (s.levelId !== p.levelId && !ownLevel.changing) takeOver()
    })

    const show = (shot: Shot) => {
      remember()
      unfollow()
      setMode('shot')
      dbg.moves++
      dbg.skipped = ''
      dbg.last = { kind: shot.kind, id: shot.kind === 'item' ? shot.item.id : shot.roomId, levelId: shot.levelId, why: shot.why, at: Date.now() }
      onLevel(shot.levelId, () => {
        if (shot.kind === 'room') {
          const room = useLayout.getState().layout?.levels.find((l) => l.id === shot.levelId)?.rooms.find((r) => r.id === shot.roomId)
          if (room) cameraApi.frame([room], 0.6)
          return
        }
        const it = shot.item
        const { y, dist } = shotOf(it)
        // things on a wall (doors, windows, a TV) from in front, the rest from the current angle
        const az = snapsToWall(it.kind, it.mount) ? it.rot : (cameraApi.view()?.azimuth ?? 0)
        cameraApi.aim(it.x, y, it.z, dist, az, 0.95)
      })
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
      remember()
      unfollow()
      setMode('her')
      dbg.following = 'her'
      // with the People panel's Follow on, that already follows her (ui/personFollow.ts)
      if (!useView.getState().follow) stop = l.startFollow(() => followed(l.people.persons), () => 0, followStairs)
    }
    const followOther = (l: Life, m: Mover) => {
      remember()
      unfollow()
      setMode('other')
      following = dbg.following = m.key
      // seen from the current angle, whichever way it turns
      const heading = cameraApi.view()?.azimuth ?? 0
      const who = (): Followed | null => {
        const q = movers(l, followed(l.people.persons)?.slot ?? null).find((o) => o.key === m.key)
        return q ? { x: q.x, y: q.y, z: q.z, eye: q.eye, head: q.head, pose: 'stand', heading, visible: true, stairs: null } : null
      }
      stop = l.startFollow(who, () => 0, undefined, { dist: m.dist, polar: m.polar })
    }
    /** Quiet times: following her, or something else while she is still */
    const roam = (l: Life, now: number) => {
      const her = followed(l.people.persons)
      const herAt = her ? track(`her:${her.slot}`, her.x, her.z, now) : 0
      const all = movers(l, her?.slot ?? null)
      const moving = all.filter((m) => now - track(m.key, m.x, m.z, now) < FRESH)
      for (const key of steps.keys()) if (!key.startsWith('her:') && !all.some((m) => m.key === key)) steps.delete(key)
      const next = moving.find((m) => m.key !== following)
      if (dbg.mode === 'home') {
        if (now - Math.max(quietAt, userAt) < T.idle) return
        if (her) followHer(l)
        else if (next) followOther(l, next)
      } else if (dbg.mode === 'her') {
        if (!her || now - Math.max(since, herAt) >= T.still) {
          if (next) followOther(l, next)
          else if (!her) goBack()
        }
      } else if (dbg.mode === 'other') {
        const gone = !all.some((m) => m.key === following)
        if (her && now - herAt < FRESH && now - since >= T.other) followHer(l)
        else if (gone || now - Math.max(since, steps.get(following ?? '')?.at ?? 0) >= T.rest) {
          if (next) followOther(l, next)
          else if (her) followHer(l)
          else goBack()
        }
      }
    }

    const tick = () => {
      if (document.hidden) {
        queue.current = []
        return
      }
      if (cameraApi.nudges() !== nudges) {
        nudges = cameraApi.nudges()
        takeOver()
      }
      const now = Date.now()
      const v = useView.getState()
      const away = useLayout.getState().mode !== 'view' || v.fps || v.plan || homeFlight.active || Boolean(useTour.getState().step)
      if (away || v.dashboard) {
        dbg.skipped = 'busy'
        queue.current = []
        quietAt = now
        if (away) release()
        else if (dbg.mode !== 'home') goBack()
        return
      }
      const shots = queue.current
      if (shots.length && now - queuedAt >= BURST) {
        if (now < Math.max(userAt + T.pause, movedAt + DWELL)) {
          dbg.skipped = 'waiting'
          // only the newest change while waiting
          queue.current = shots.slice(-1)
        } else {
          queue.current = []
          movedAt = quietAt = now
          show(pick(shots))
          return
        }
      }
      if (dbg.mode === 'shot') {
        // a click on the scene (a device's controls) keeps it there a little longer
        if (now - since >= T.shot && now >= userAt + T.pause) goBack()
      } else if (life) roam(life, now)
    }
    const timer = window.setInterval(tick, TICK)
    kick.current = () => {
      if (queue.current.length === 1) queuedAt = Date.now()
    }

    // HA state changes, mapped to the items they are bound to (any floor), else to the room of their HA area
    const unsub = useHa.subscribe((s, p) => {
      if (s.entities === p.entities || !Object.keys(p.entities).length) return
      const layout = useLayout.getState().layout
      if (!layout) return
      let index: Map<string, { item: Item; levelId: string }> | null = null
      for (const id in s.entities) {
        const a = p.entities[id]
        const b = s.entities[id]
        if (!a || a === b || !worth(id, a, b)) continue
        if (!index) {
          index = new Map()
          for (const lv of layout.levels) for (const it of lv.items) for (const e of bindingsOf(it)) if (!index.has(e)) index.set(e, { item: it, levelId: lv.id })
        }
        const why = `${id}: ${a.state} > ${b.state}`
        const hit = index.get(id)
        if (hit) queue.current.push({ kind: 'item', ...hit, why })
        else {
          const area = s.registry?.entityArea[id]
          const lv = area ? layout.levels.find((l) => l.rooms.some((r) => r.areaId === area && !isOutdoor(r))) : null
          const room = lv?.rooms.find((r) => r.areaId === area)
          if (lv && room) queue.current.push({ kind: 'room', roomId: room.id, levelId: lv.id, why })
          else continue
        }
        kick.current()
      }
    })
    return () => {
      off = true
      unsub()
      unview()
      unlevel()
      window.clearInterval(timer)
      window.removeEventListener('pointerdown', onDown, opts)
      window.removeEventListener('pointermove', onMove, opts)
      window.removeEventListener('pointerup', onUp, opts)
      window.removeEventListener('pointercancel', onUp, opts)
      window.removeEventListener('wheel', onWheel, opts)
      window.removeEventListener('keydown', onKey, opts)
      if (dbg.mode !== 'home') goBack()
      queue.current = []
    }
  }, [on])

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
    queue.current.push({ ...shot, why: `water: ${was} > ${water}` })
    kick.current()
  }, [water, on])
}
