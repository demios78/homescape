import { create } from 'zustand'

/*
 * The purple glow on items whose state just changed (scene/Selection.tsx > ItemGlow), started by the auto camera and the
 * screen saver once the camera is there (ui/autoCamera.ts). Only state here: this file is in the main bundle, without three.
 */

/** How long it glows (ms) and how many times it swells and fades in that time */
export const GLOW_MS = 2000
export const GLOW_PULSES = 2

export const useGlow = create<{ ids: string[] }>(() => ({ ids: [] }))

let timer = 0

/** Glows these items after `wait` ms; replaces a glow that is running or waiting (none: only ends it) */
export function glow(ids: string[], wait = 0) {
  window.clearTimeout(timer)
  if (useGlow.getState().ids.length) useGlow.setState({ ids: [] })
  if (!ids.length) return
  timer = window.setTimeout(() => {
    useGlow.setState({ ids })
    timer = window.setTimeout(() => useGlow.setState({ ids: [] }), GLOW_MS)
  }, wait)
}
