import { useEffect, useRef } from 'react'
import { deviceClass, domainOf } from '@/ha/derive'
import { useHa } from '@/ha/store'
import type { HassEntity } from '@/ha/types'
import { bindingsOf } from '@/model/bindings'
import { CATALOG, sizeOf } from '@/model/catalog'
import { isOutdoor, roomAt } from '@/model/geometry'
import { useLayout } from '@/model/layoutStore'
import { bathSpots, dishSpot, faucetSpots } from '@/model/people'
import { CEILING, snapsToWall } from '@/model/rules'
import type { Item, Level } from '@/model/types'
import { cameraApi, homeFlight, useView } from '@/scene/camera'
import { useWaterRunning } from '@/scene/kit/water'
import { useTour } from '@/scene/tour'

/*
 * Auto camera (useView.autoCamera, the eye button in the tool column): when something in the home changes, the camera turns,
 * pans and zooms to it: a light or switch, a door or window opening or closing, a lock, a cover, the TV, the vacuum starting
 * or docking, the faucet or shower running or stopping (the water meter's flow), an alarm or a leak. Seen from in front for
 * things on a wall (doors, windows, a TV), from the current angle otherwise; several things at once in one room frame the
 * room. Changes on another floor switch to that floor. It waits while the person moves the camera (10 s), in Edit, the walk,
 * the plan view and the Dashboard; motion sensors are left out (they change all the time).
 */

/** Domains whose state changes are worth a look */
const DOMAINS = ['light', 'switch', 'fan', 'cover', 'lock', 'media_player', 'climate', 'vacuum', 'lawn_mower', 'valve', 'humidifier', 'water_heater', 'input_boolean', 'siren', 'alarm_control_panel']
/** binary_sensor device classes worth a look (doors and windows, safety); motion and presence are too frequent */
const SENSORS = ['door', 'window', 'opening', 'garage_door', 'moisture', 'smoke', 'gas', 'carbon_monoxide', 'safety', 'problem', 'tamper']
/** Seconds the camera waits after the person touched the view, and stays on one thing before the next */
const USER_PAUSE = 10_000
const DWELL = 3500
/** Changes arriving within this window are taken together (a scene turning on several lights) */
const BURST = 450

type Shot = { kind: 'item'; item: Item; levelId: string; why: string } | { kind: 'room'; roomId: string; levelId: string; why: string }

/** Test hook (window.__homescape.autoCamera): the last move */
export const autoCameraDebug = { moves: 0, last: null as null | { kind: string; id: string; levelId: string; why: string; at: number }, skipped: '' }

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

export function useAutoCamera() {
  const on = useView((s) => s.autoCamera)
  const water = useWaterRunning()
  const queue = useRef<Shot[]>([])
  const kick = useRef<() => void>(() => {})
  const lastWater = useRef<Shot | null>(null)

  useEffect(() => {
    if (!on) return
    let userAt = 0
    let movedAt = 0
    let timer = 0
    const touched = (e: Event) => {
      // the person's own camera moves (on the scene) or keys; panels and buttons do not count
      if (e.type === 'keydown' || (e.target as Element | null)?.closest?.('canvas')) userAt = Date.now()
    }
    const opts = { capture: true, passive: true }
    window.addEventListener('pointerdown', touched, opts)
    window.addEventListener('wheel', touched, opts)
    window.addEventListener('keydown', touched, opts)

    const busy = () => {
      const v = useView.getState()
      return useLayout.getState().mode !== 'view' || v.fps || v.plan || v.dashboard || homeFlight.active || document.hidden || Boolean(useTour.getState().step)
    }
    const run = () => {
      timer = 0
      const shots = queue.current
      if (!shots.length) return
      const now = Date.now()
      const wait = Math.max(userAt + USER_PAUSE, movedAt + DWELL) - now
      if (busy() || wait > 0) {
        autoCameraDebug.skipped = busy() ? 'busy' : 'waiting'
        // keeps only the newest change while waiting
        queue.current = shots.slice(-1)
        timer = window.setTimeout(run, Math.max(500, wait))
        return
      }
      queue.current = []
      const layout = useLayout.getState().layout
      // several things in the same room at once: the room; else the newest one
      const rooms = new Set(
        shots.map((s) => {
          if (s.kind === 'room') return `${s.levelId}/${s.roomId}`
          const lv = layout?.levels.find((l) => l.id === s.levelId)
          return `${s.levelId}/${lv ? roomAt(lv.rooms, s.item.x, s.item.z)?.id : ''}`
        }),
      )
      const items = new Set(shots.map((s) => (s.kind === 'item' ? s.item.id : s.roomId)))
      let shot = shots[shots.length - 1]
      if (rooms.size === 1 && items.size > 1) {
        const [levelId, roomId] = [...rooms][0].split('/')
        if (roomId) shot = { kind: 'room', roomId, levelId, why: shot.why }
      }
      movedAt = now
      show(shot)
    }
    const show = (shot: Shot) => {
      const lay = useLayout.getState()
      autoCameraDebug.moves++
      autoCameraDebug.skipped = ''
      autoCameraDebug.last = { kind: shot.kind, id: shot.kind === 'item' ? shot.item.id : shot.roomId, levelId: shot.levelId, why: shot.why, at: Date.now() }
      const go = () => {
        if (shot.kind === 'room') useView.getState().request({ kind: 'room', id: shot.roomId })
        else {
          const it = shot.item
          const { y, dist } = shotOf(it)
          // things on a wall (doors, windows, a TV) from in front, the rest from the current angle
          const az = snapsToWall(it.kind, it.mount) ? it.rot : (cameraApi.view()?.azimuth ?? 0)
          cameraApi.aim(it.x, y, it.z, dist, az, 0.95)
        }
      }
      if (lay.levelId !== shot.levelId) {
        lay.setLevel(shot.levelId)
        // the floor's meshes move first; then the camera
        window.setTimeout(go, 120)
      } else go()
    }
    kick.current = () => {
      if (!timer) timer = window.setTimeout(run, BURST)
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
      unsub()
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', touched, opts)
      window.removeEventListener('wheel', touched, opts)
      window.removeEventListener('keydown', touched, opts)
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
