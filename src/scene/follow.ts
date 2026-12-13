import type { BufferGeometry } from 'three'
import { nearbyMeshes } from '@/dev/sceneProbe'
import type { SightJob, SightResult } from '@/dev/sightWorker'
import type { Pose } from '@/model/people'
import { cameraApi, useView } from './camera'
import type { peopleDebug } from './People'

/*
 * Following a person with the camera (the routine tour's "Keep her centered" and the People panel's Follow): a level view
 * of their front, eased; when furniture hides their head the camera swings clockwise to the first angle that shows it (a
 * sight test in a worker, dev/sightWorker.ts), and back to their front once that is clear. When the person turns, tilts
 * or zooms the camera, their view becomes the baseline. Interior walls are low meanwhile so walls do not hide them (the
 * setting comes back when following stops; it is kept in storage, so a reload while following restores it). Off the
 * viewed floor (hurrying to the stairs) the camera waits at the stairs they will appear on. The auto camera
 * (ui/autoCamera.ts) also follows pets, the robot vacuum and street life with it.
 */

/** A followed person (People.tsx > peopleDebug) */
export type Person = (typeof peopleDebug)['persons'][number]
/** Anything that can be followed; `eye` and `head` (m above its y) when it is not a person */
export type Followed = Pick<Person, 'x' | 'y' | 'z' | 'pose' | 'heading' | 'visible' | 'stairs'> & { eye?: number; head?: number }

const WALLS_KEY = 'homescape-tour-walls'
/** Camera distance while following her: she fills a third to a half of the screen's height */
const CLOSE = 4.6
/** Following her: the default tilt (polar angle), 20 degrees above level, around her chest height by pose; the sight test aims at her head */
const TILT = Math.PI / 2 - (20 * Math.PI) / 180
const EYE: Record<Pose, number> = { stand: 1.2, sit: 0.9, lie: 0.75 }
const HEAD: Record<Pose, number> = { stand: 1.55, sit: 1.15, lie: 0.65 }
/** How often the sight test runs (ms) and its clockwise step (degrees) */
const SIGHT_MS = 2000
const SIGHT_STEP = 15
/** Distances tried when no angle sees her head from the usual one */
const NEARER = [CLOSE, 3.2, 2.2, 1.5]
/** Time constant (s) of the move from where the camera looked to the person when following starts */
const ARRIVE = 0.8
/** Follow cameras running (one hands over to the next): the walls and camera limits come back when the last one stops */
let running = 0

/**
 * A slow change of the view while following (the screen saver: nothing may stay put on the screen): added to the angle and
 * tilt (radians), times the distance, and how far beside and above its middle they are (m); `cut` jumps there at once
 */
export type Sway = { turn: number; polar: number; zoom: number; side: number; up: number; cut?: boolean }

/** Low interior walls until the returned function is called (the last release brings back the walls and camera limits) */
export function holdWalls(): () => void {
  running++
  if (!localStorage.getItem(WALLS_KEY)) localStorage.setItem(WALLS_KEY, useView.getState().innerWalls)
  useView.getState().setInnerWalls('low')
  return () => {
    if (--running > 0) return
    cameraApi.endGlide()
    const was = localStorage.getItem(WALLS_KEY)
    if (was) {
      useView.getState().setInnerWalls(was === 'low' ? 'low' : 'full')
      localStorage.removeItem(WALLS_KEY)
    }
  }
}

/**
 * Starts following `who()` every animation frame (`left()`: the width of a panel on the left to center beside; `tick`:
 * called with the person each frame; `view`: the first distance and polar angle, `sway` a slow change of the view). Returns the stop function.
 */
export function startFollow<T extends Followed>(who: () => T | null | undefined, left: () => number = () => 0, tick?: (me: T) => void, view: { dist?: number; polar?: number; sway?: () => Sway } = {}): () => void {
  const release = holdWalls()
  let raf = 0
  let last = performance.now()
  let checked = 0
  // the sight test runs in a worker; its answer (the first clear spot) is taken when it comes
  let asked = 0
  // geometries the worker already has (each is sent once)
  const sent = new WeakSet<BufferGeometry>()
  const answers = new Map<number, { offset: number; dist: number }[]>()
  const worker = new Worker(new URL('../dev/sightWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SightResult>) => {
    const spots = answers.get(e.data.id)
    answers.delete(e.data.id)
    const best = spots && e.data.clear >= 0 ? spots[e.data.clear] : null
    // not while the person is moving the camera (their view wins)
    if (best && !cameraApi.userMoving()) ({ offset, dist } = best)
  }
  // the view of her: TILT from her front at CLOSE until the person turns, tilts or zooms the camera; then their angle
  // relative to her heading (radians), their polar angle and distance (turning following off and on resets it)
  const base = { turn: 0, polar: view.polar ?? TILT, dist: view.dist ?? CLOSE }
  let moving = false
  // the sight test's answer: a further clockwise turn from that view (degrees) and the distance
  let offset = 0
  let dist = base.dist
  // what is left of the way from where the camera looked at first: the target eases to them instead of jumping
  let lag: [number, number, number] | null = null
  const track = () => {
    raf = requestAnimationFrame(track)
    const me = who()
    if (!me) return
    tick?.(me)
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    // on the stairs her feet are above or below the viewed floor
    const eye = (me.eye ?? EYE[me.pose]) + me.y
    // she is centered between this panel and the right panel
    const leftPx = left()
    const soft = (x: number, y: number, z: number): [number, number, number] => {
      if (!lag) {
        const v = cameraApi.view()
        lag = v ? [v.x - x, v.y - y, v.z - z] : [0, 0, 0]
      }
      const k = Math.exp(-dt / ARRIVE)
      lag = [lag[0] * k, lag[1] * k, lag[2] * k]
      return [x + lag[0], y + lag[1], z + lag[2]]
    }
    // off the viewed floor (hurrying to the stairs): the camera waits at the stairs she will appear on
    if (!me.visible) {
      if (me.stairs) cameraApi.glideTarget(...soft(me.stairs.x, me.stairs.y, me.stairs.z), leftPx)
      if (view.sway && !view.sway().cut) cameraApi.drift(0.03 * dt)
      return
    }
    // the person moving the camera: only the target follows her; once they let go, their view becomes the baseline
    if (cameraApi.userMoving()) {
      moving = true
      cameraApi.glideTarget(...soft(me.x, eye, me.z), leftPx)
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
      const head: [number, number, number] = [me.x, (me.head ?? HEAD[me.pose]) + me.y, me.z]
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
      worker.postMessage(job, [meshes.buffer, job.lines.buffer, ...geos.map((g) => g.tris.buffer)])
    }
    const az = me.heading - base.turn - (offset * Math.PI) / 180
    if (!view.sway) return cameraApi.glide(...soft(me.x, eye, me.z), az, base.polar, dist, dt, leftPx)
    const s = view.sway()
    const a = az + s.turn
    cameraApi.glide(...soft(me.x + Math.cos(a) * s.side, eye + s.up, me.z - Math.sin(a) * s.side), a, base.polar + s.polar, dist * s.zoom, s.cut ? Infinity : dt, leftPx)
  }
  track()
  return () => {
    cancelAnimationFrame(raf)
    worker.terminate()
    release()
  }
}
