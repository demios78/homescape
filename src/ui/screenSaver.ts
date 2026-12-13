import { useEffect } from 'react'
import { create } from 'zustand'
import { useLayout } from '@/model/layoutStore'
import { homeFlight, resizeHold, useView } from '@/scene/camera'
import { useTour } from '@/scene/tour'
import { fullscreenButton, isFullscreen, isIOS, isStandalone } from './fullscreen'
import { useQuick } from './quickState'

/*
 * Screen saver (useView.saver): only the scene stays (the UI fades out, index.css > data-saver; a triggered alarm's banner
 * stays) and the camera shows the home by itself: the realistic woman while she moves, parts of the house while she is
 * still, whatever changes state at once (ui/autoCamera.ts drives it, with the settings below). It starts from its button or
 * after a while without input, and any input ends it; that first input only wakes, it never reaches the scene or the UI.
 * Nothing may stay put on the screen while it runs (burn-in): the view always moves, and so does the alarm's banner.
 */

/** The defaults, in one place: shortest and longest shot (s), how long she is still before the house is shown (s), start without input (min, 0: never) */
export const SAVER_DEFAULTS = { minShot: 5, maxShot: 10, still: 15, idle: 5 }
export type SaverSettings = typeof SAVER_DEFAULTS
/** What the settings accept */
export const SAVER_LIMITS: Record<keyof SaverSettings, [number, number]> = { minShot: [3, 120], maxShot: [3, 120], still: [5, 600], idle: [0, 120] }
const KEY = 'homescape-screen-saver'
/** How long the UI takes to fade out and back in (index.css has the same times) */
export const FADE_OUT = 1000
const FADE_IN = 300
/** Mouse movement (px) that ends it; a pause this long (ms) starts measuring again, so jitter never adds up */
const MOVE_PX = 10
const MOVE_GAP = 1000
/** Mouse movement right after the start does not count (the hand leaving the button, entering fullscreen) */
const GRACE = 1500

const clamp = (k: keyof SaverSettings, v: unknown) => {
  const [lo, hi] = SAVER_LIMITS[k]
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : SAVER_DEFAULTS[k]
}

function read(): SaverSettings {
  let v: Partial<SaverSettings> = {}
  try {
    v = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaverSettings> | null) ?? {}
  } catch {
    /* storage unavailable or damaged: the defaults */
  }
  const minShot = clamp('minShot', v.minShot)
  return { minShot, maxShot: Math.max(minShot, clamp('maxShot', v.maxShot)), still: clamp('still', v.still), idle: clamp('idle', v.idle) }
}

export const useSaver = create<SaverSettings & { change: (k: keyof SaverSettings, v: number) => void }>((set, get) => ({
  ...read(),
  change: (k, value) => {
    const v = clamp(k, value)
    const all: SaverSettings = { ...get() }
    all[k] = v
    const { minShot, maxShot, still, idle } = all
    // the shortest shot is never longer than the longest: the other one follows
    const next = { minShot: k === 'maxShot' ? Math.min(minShot, v) : minShot, maxShot: k === 'minShot' ? Math.max(maxShot, v) : maxShot, still, idle }
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* storage unavailable: for this session only */
    }
    set(next)
  },
}))

/** A promo video is being recorded (npm run promo): no start by itself */
const capturing = () => {
  try {
    return Boolean(localStorage.getItem('homescape-capture'))
  } catch {
    return false
  }
}

/** Whether it may start now: only over the 3D view, with nothing open */
function canStart() {
  const L = useLayout.getState()
  const v = useView.getState()
  if (v.saver || v.fps || v.plan || v.dashboard || homeFlight.active || document.hidden) return false
  if (L.mode !== 'view' || !L.layout?.levels.some((l) => l.rooms.length)) return false
  if (useTour.getState().step || location.hash.startsWith('#tour')) return false
  return !document.querySelector('[role="dialog"], [aria-modal="true"]')
}

/** Entered fullscreen for the saver: it leaves it again */
let ownFullscreen = false

/** Starts it; `button`: from a click, which may also enter fullscreen (browsers refuse it otherwise) */
export function startSaver(button = false) {
  if (!canStart()) return false
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  useView.setState({ saver: true })
  if (button && !isIOS() && !isStandalone() && !isFullscreen() && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(
      () => {
        ownFullscreen = true
        if (!useView.getState().saver) leaveFullscreen()
      },
      () => {},
    )
  }
  return true
}

/**
 * The fullscreen buttons: the screen saver, in fullscreen. Where it cannot start (Edit, the Dashboard, the plan view...) plain
 * fullscreen; already fullscreen they leave it, and on iPad they open the "Add to Home Screen" guide (ui/fullscreen.ts)
 */
export function fullscreenSaver() {
  if (isFullscreen() || isIOS() || !startSaver(true)) fullscreenButton()
}

function leaveFullscreen() {
  if (!ownFullscreen) return
  ownFullscreen = false
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
}

export function stopSaver() {
  if (!useView.getState().saver) return
  // leaving fullscreen resizes the window, which would frame the whole home over the restored view (CameraRig)
  resizeHold.until = performance.now() + 2000
  useView.setState({ saver: false })
  leaveFullscreen()
}

const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup']

/** While it runs: the first input ends it and is swallowed to its end (the click after a press, a held key, the rest of a wheel swipe) */
function watchInput() {
  const startedAt = performance.now()
  let from: { x: number; y: number; at: number } | null = null
  /** The input that ended it, until it is over */
  let waking: 'pointer' | 'key' | 'wheel' | null = null
  let key = ''
  let released = false
  let timer = 0
  const end = () => {
    window.clearTimeout(timer)
    for (const type of EVENTS) window.removeEventListener(type, on, true)
    window.removeEventListener('blur', onBlur)
  }
  const endIn = (ms: number) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(end, ms)
  }
  // the release of a key or button held while the window loses focus never arrives
  const onBlur = () => {
    if (waking) end()
  }
  const on = (e: Event) => {
    // the triggered alarm's banner works as usual (disarming, its code field)
    if (!waking && e.type !== 'pointermove' && e.target instanceof Element && e.target.closest('[data-saver-keep]')) return
    // a new press after the waking one is a normal one again
    if (waking === 'pointer' && released && e.type === 'pointerdown') return end()
    if (waking === 'key' && (!(e instanceof KeyboardEvent) || e.code !== key)) return
    if (waking === 'wheel' && e.type !== 'wheel') return
    e.stopImmediatePropagation()
    if (e.cancelable) e.preventDefault()
    if (waking) {
      if (waking === 'wheel') endIn(250)
      else if (e.type === 'pointerup' || e.type === 'pointercancel') {
        released = true
        endIn(400)
      } else if (e.type === 'keyup') end()
      return
    }
    if (e.type === 'pointerdown') waking = 'pointer'
    else if (e.type === 'wheel') {
      waking = 'wheel'
      endIn(250)
    } else if (e instanceof KeyboardEvent && e.type === 'keydown' && !e.repeat) {
      waking = 'key'
      key = e.code
    } else if (e instanceof PointerEvent && e.type === 'pointermove') {
      const now = performance.now()
      if (!from || now - from.at > MOVE_GAP || now - startedAt < GRACE) from = { x: e.screenX, y: e.screenY, at: now }
      from.at = now
      if (Math.hypot(e.screenX - from.x, e.screenY - from.y) < MOVE_PX) return
      end()
    } else return
    stopSaver()
  }
  for (const type of EVENTS) window.addEventListener(type, on, { capture: true, passive: false })
  window.addEventListener('blur', onBlur)
  // ended some other way: the listeners go too, unless the waking input still has to be swallowed
  return () => {
    if (!waking) end()
  }
}

/** Keeps the screen on where the browser can (again after the tab was hidden) */
function keepAwake() {
  let off = false
  let lock: WakeLockSentinel | null = null
  const ask = () => {
    if (off || document.hidden || !navigator.wakeLock) return
    navigator.wakeLock.request('screen').then(
      (l) => {
        if (off) void l.release().catch(() => {})
        else lock = l
      },
      () => {},
    )
  }
  ask()
  document.addEventListener('visibilitychange', ask)
  return () => {
    off = true
    document.removeEventListener('visibilitychange', ask)
    void lock?.release().catch(() => {})
  }
}

export function useScreenSaver() {
  const on = useView((s) => s.saver)
  const idle = useSaver((s) => s.idle)

  // after a while without input
  useEffect(() => {
    if (on || idle <= 0) return
    let last = Date.now()
    const touch = () => void (last = Date.now())
    const types = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']
    for (const type of types) window.addEventListener(type, touch, { capture: true, passive: true })
    document.addEventListener('visibilitychange', touch)
    const timer = window.setInterval(() => {
      if (Date.now() - last >= idle * 60_000 && !capturing()) startSaver()
    }, 1000)
    return () => {
      window.clearInterval(timer)
      for (const type of types) window.removeEventListener(type, touch, true)
      document.removeEventListener('visibilitychange', touch)
    }
  }, [on, idle])

  useEffect(() => {
    if (!on) return
    document.body.dataset.saver = 'on'
    const unwatch = watchInput()
    const sleep = keepAwake()
    // Esc in fullscreen only tells that fullscreen ended
    const onFullscreen = () => {
      if (!ownFullscreen || document.fullscreenElement) return
      ownFullscreen = false
      stopSaver()
    }
    document.addEventListener('fullscreenchange', onFullscreen)
    // what is selected or hovered goes once the UI has faded; the selection comes back at the end
    const { selection } = useLayout.getState()
    const timer = window.setTimeout(() => {
      useQuick.getState().hide()
      useLayout.setState({ selection: null })
    }, FADE_OUT)
    return () => {
      // the UI fades back in, then the fade's styles go
      document.body.dataset.saver = 'out'
      window.setTimeout(() => {
        if (document.body.dataset.saver === 'out') delete document.body.dataset.saver
      }, FADE_IN + 100)
      window.clearTimeout(timer)
      if (selection && useLayout.getState().mode === 'view') useLayout.setState({ selection })
      document.removeEventListener('fullscreenchange', onFullscreen)
      unwatch()
      sleep()
    }
  }, [on])
}
