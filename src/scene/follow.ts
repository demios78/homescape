import type { BufferGeometry } from 'three'
import { nearbyMeshes } from '@/dev/sceneProbe'
import type { SightJob, SightResult } from '@/dev/sightWorker'
import type { Pose } from '@/model/people'
import { cameraApi, useView, type CameraEase, type CameraGoal } from './camera'
import type { peopleDebug } from './People'

/*
 * Following someone with the camera: where the camera should be to see them (`follower`). The auto camera
 * (ui/autoCamera.ts: the realistic woman, and whatever else moves) and the routine tour's "Keep her centered"
 * (`startFollow`) use it; cameraApi.steer does the moving.
 *
 * The view keeps its compass angle while they walk and turn. It changes only when furniture really hides their head (a
 * sight test in a worker, dev/sightWorker.ts, failing twice in a row): to the nearest angle that shows it, or nearer; and
 * once they have settled somewhere with their back to the camera: to the nearest angle that shows their face. Small
 * movements stay inside a dead zone. When the person turns, tilts or zooms the camera, their view is kept instead.
 * Interior walls are low meanwhile (holdWalls). Off the viewed floor (hurrying to the stairs) the camera waits at the
 * stairs they will appear on.
 */

/** A followed person (People.tsx > peopleDebug) */
export type Person = (typeof peopleDebug)['persons'][number]
/** Anything that can be followed; `eye` and `head` (m above its y) when it is not a person */
export type Followed = Pick<Person, 'x' | 'y' | 'z' | 'pose' | 'heading' | 'visible' | 'stairs'> & { walking?: boolean; eye?: number; head?: number }

const WALLS_KEY = 'homescape-tour-walls'
/** Camera distance while following her: she fills a third to a half of the screen's height */
const CLOSE = 4.6
/** Following her: the default tilt (polar angle), 20 degrees above level, around her chest height by pose; the sight test aims at her head */
const TILT = Math.PI / 2 - (20 * Math.PI) / 180
const EYE: Record<Pose, number> = { stand: 1.2, sit: 0.9, lie: 0.75 }
const HEAD: Record<Pose, number> = { stand: 1.55, sit: 1.15, lie: 0.65 }
/** How often the sight test runs (ms), its step (radians), and the least time between two turns (ms) */
const SIGHT_MS = 2000
const SIGHT_STEP = Math.PI / 12
const TURN_REST = 6000
/** Distances tried when no angle nearby sees her head from the usual one */
const NEARER = [CLOSE, 3.2, 2.2, 1.5]
/** They move this far (m) from the middle before the camera goes along */
const DEAD_ZONE = 0.25
/** Settled for this long (ms) with their back to the camera (farther than this from their front, radians): it goes around to their face */
const SETTLED = 3000
const BACK = 1.8
const FACE = 1.05
/** Low walls asked for by this many at once: they come back when the last one lets go */
let holding = 0

/** Low interior walls until the returned function is called (kept in storage, so a reload meanwhile brings the setting back) */
export function holdWalls(): () => void {
  holding++
  if (!localStorage.getItem(WALLS_KEY)) localStorage.setItem(WALLS_KEY, useView.getState().innerWalls)
  useView.getState().setInnerWalls('low')
  return () => {
    if (--holding > 0) return
    const was = localStorage.getItem(WALLS_KEY)
    if (was) {
      useView.getState().setInnerWalls(was === 'low' ? 'low' : 'full')
      localStorage.removeItem(WALLS_KEY)
    }
  }
}

const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

/** How the camera moves while following: gently at first, closer behind them once it has arrived; turns are slow */
export const followEase = (age: number): CameraEase => ({ time: 0.4 + 0.6 * Math.exp(-age / 1500), turnTime: 1.3, turnSpeed: 0.6 })

/**
 * Follows `who()`: `goal(now)` every frame tells where the camera should be (null: nothing to see). `left()`: the width of
 * a panel on the left to center beside; `tick`: called with them each frame; `dist`, `polar`: the first view.
 */
export function follower<T extends Followed>(who: () => T | null | undefined, opt: { left?: () => number; tick?: (me: T) => void; dist?: number; polar?: number } = {}) {
  const base = { polar: opt.polar ?? TILT, dist: opt.dist ?? CLOSE }
  let azimuth: number | null = null
  let dist = base.dist
  let anchor: { x: number; z: number } | null = null
  /** The person chose the angle: it is not turned to their face */
  let own = false
  let checked = 0
  let turned = 0
  let blocked = 0
  let clearAgain = 0
  let first = true
  let stillSince = 0
  let faced = false
  // the sight test runs in a worker; its answer (the first clear spot) is taken when it comes
  let asked = 0
  let ignore = 0
  type Spot = { azimuth: number; dist: number; kind: 'usual' | 'now' | 'face' | 'other' }
  const answers = new Map<number, Spot[]>()
  // geometries the worker already has (each is sent once)
  const sent = new WeakSet<BufferGeometry>()
  const worker = new Worker(new URL('../dev/sightWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SightResult>) => {
    const spots = answers.get(e.data.id)
    answers.delete(e.data.id)
    const best = spots && e.data.clear >= 0 ? spots[e.data.clear] : null
    // not while the person is moving the camera (their view wins), nor an answer about the view before that
    if (!best || e.data.id <= ignore || cameraApi.userMoving()) return
    const now = performance.now()
    const take = () => {
      azimuth = best.azimuth
      dist = best.dist
      blocked = clearAgain = 0
      turned = now
    }
    if (best.kind === 'face') {
      faced = true
      take()
    } else if (best.kind === 'now') blocked = clearAgain = 0
    else if (best.kind === 'usual') {
      // back to the usual distance once it has been clear for a while
      blocked = 0
      if (dist !== best.dist && ++clearAgain >= 3) take()
    } else if (first || (++blocked >= 2 && now - turned > TURN_REST)) take()
    first = false
  }

  const look = (me: T, now: number, eye: number, leftPx: number) => {
    const here = azimuth ?? 0
    const head: [number, number, number] = [me.x, (me.head ?? HEAD[me.pose]) + me.y, me.z]
    const spots: Spot[] = []
    const around = (d: number, from: number, to: number) => {
      for (let o = from; o <= to + 1e-6; o += SIGHT_STEP) for (const side of o > 0 ? [1, -1] : [1]) spots.push({ azimuth: here + side * o, dist: d, kind: 'other' })
    }
    const away = turnBetween(here, me.heading)
    if (me.walking === false && !own && !faced && Math.abs(away) > BACK && (first || (now - stillSince > SETTLED && now - turned > TURN_REST))) {
      // the nearest angle that shows their face first, then nearer to their front
      for (let o = FACE; o >= -FACE; o -= SIGHT_STEP) spots.push({ azimuth: me.heading + Math.sign(away) * o, dist: base.dist, kind: 'face' })
    }
    // the view as it is, at the usual distance or as near as it is now; then the smallest change that sees their head
    spots.push({ azimuth: here, dist: base.dist, kind: 'usual' })
    if (dist !== base.dist) spots.push({ azimuth: here, dist, kind: 'now' })
    const near = NEARER.filter((n) => n < base.dist - 0.3)
    around(base.dist, SIGHT_STEP, Math.PI / 2)
    for (const d of near) around(d, 0, Math.PI / 2)
    around(base.dist, Math.PI / 2 + SIGHT_STEP, Math.PI)
    for (const d of near) around(d, Math.PI / 2 + SIGHT_STEP, Math.PI)
    // from where the camera really is: shifted sideways along its right vector (cos a, 0, -sin a) by the focal offset
    const lines: number[] = []
    for (const s of spots) {
      const side = cameraApi.sideShift(s.dist, leftPx)
      const flat = s.dist * Math.sin(base.polar)
      lines.push(me.x + Math.sin(s.azimuth) * flat + Math.cos(s.azimuth) * side, eye + s.dist * Math.cos(base.polar), me.z + Math.cos(s.azimuth) * flat - Math.sin(s.azimuth) * side, ...head)
    }
    // only meshes near the lines can block them: within the farthest camera spot (its distance and sideways shift)
    const far = Math.max(base.dist, CLOSE)
    const { geos, meshes } = nearbyMeshes(head, Math.hypot(far, cameraApi.sideShift(far, leftPx)) + 0.5, sent)
    const job: SightJob = { id: ++asked, geos, meshes, lines: new Float32Array(lines), near: 0.3 }
    answers.set(job.id, spots)
    worker.postMessage(job, [meshes.buffer, job.lines.buffer, ...geos.map((g) => g.tris.buffer)])
  }

  return {
    goal: (now: number): CameraGoal | null => {
      const me = who()
      if (!me) return null
      opt.tick?.(me)
      const leftPx = opt.left?.() ?? 0
      azimuth ??= cameraApi.view()?.azimuth ?? 0
      const from = (x: number, y: number, z: number): CameraGoal => ({ x, y, z, azimuth: azimuth ?? 0, polar: base.polar, distance: dist, leftPx })
      // off the viewed floor (hurrying to the stairs): the camera waits at the stairs they will appear on
      if (!me.visible) return me.stairs ? from(me.stairs.x, me.stairs.y, me.stairs.z) : null
      if (me.walking !== false) {
        stillSince = now
        faced = false
      }
      const off = anchor ? Math.hypot(me.x - anchor.x, me.z - anchor.z) : Infinity
      if (!anchor || off > 4) anchor = { x: me.x, z: me.z }
      else if (off > DEAD_ZONE) {
        const k = (off - DEAD_ZONE) / off
        anchor = { x: anchor.x + (me.x - anchor.x) * k, z: anchor.z + (me.z - anchor.z) * k }
      }
      // on the stairs their feet are above or below the viewed floor
      const eye = (me.eye ?? EYE[me.pose]) + me.y
      if (now - checked > SIGHT_MS && !cameraApi.userMoving()) {
        checked = now
        look(me, now, eye, leftPx)
      }
      return from(anchor.x, eye, anchor.z)
    },
    /** The person turned, tilted or zoomed the camera: that is the view from now on */
    adopt: () => {
      const v = cameraApi.view()
      if (!v) return
      azimuth = v.azimuth
      base.polar = v.polar
      base.dist = dist = Math.min(30, v.distance)
      own = true
      first = false
      blocked = 0
      ignore = asked
      turned = performance.now()
    },
    stop: () => worker.terminate(),
  }
}

/** Follows `who()` until the returned function is called (the routine tour; the auto camera has its own loop) */
export function startFollow<T extends Followed>(who: () => T | null | undefined, left?: () => number): () => void {
  const release = holdWalls()
  const f = follower(who, { left })
  const start = performance.now()
  let raf = 0
  let last = start
  let moving = false
  const run = () => {
    raf = requestAnimationFrame(run)
    const now = performance.now()
    const dt = (now - last) / 1000
    last = now
    const free = cameraApi.userMoving()
    if (moving && !free) f.adopt()
    moving = free
    const goal = f.goal(now)
    if (goal) cameraApi.steer(goal, dt, free ? { free, time: 0.4 } : followEase(now - start))
  }
  run()
  return () => {
    cancelAnimationFrame(raf)
    f.stop()
    release()
    cameraApi.endSteer()
  }
}
