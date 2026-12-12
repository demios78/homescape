import { useEffect } from 'react'
import { useLayout } from '@/model/layoutStore'
import { isWoman, useView } from '@/scene/camera'
import type { Person } from '@/scene/follow'
import { useTour } from '@/scene/tour'

/** True while the app itself changes the viewed floor (following someone, the auto camera), not the person */
export const ownLevel = { changing: false }
export function showLevel(id: string) {
  ownLevel.changing = true
  useLayout.getState().setLevel(id)
  ownLevel.changing = false
}

/** Whom the camera follows: whoever wears one of the realistic woman's outfits, else person 1 */
export function followed(persons: Person[]): Person | null {
  const v = useView.getState()
  const slot = Math.max(0, v.outfits.slice(0, v.residents).findIndex(isWoman))
  return persons.find((p) => p.slot === slot) ?? persons[0] ?? null
}

/** When they take the stairs, the view switches to the other floor a third of the way along */
export function followStairs(me: Person) {
  if (me.stairsTo && me.stairsTo !== useLayout.getState().levelId && me.stairsDone >= 1 / 3) showLevel(me.stairsTo)
}

/**
 * The People panel's Follow (useView.follow): in View the camera keeps the realistic woman centered (whoever wears one of her
 * outfits; else person 1), with the routine tour's follow camera (scene/follow.ts, loaded on demand: it holds three code).
 * It pauses while Edit, the walk, the Dashboard or the routine tour is open and while the auto camera shows something else
 * (useView.autoHold; the setting stays). When she takes the stairs
 * to another floor, the view switches there once she is a third of the way along them.
 */
export function usePersonFollow() {
  const follow = useView((s) => s.follow)
  const people = useView((s) => s.people)
  const hold = useView((s) => s.autoHold)
  const fps = useView((s) => s.fps)
  const dashboard = useView((s) => s.dashboard)
  const mode = useLayout((s) => s.mode)
  const tour = useTour((s) => s.step)
  const active = follow && !hold && people && mode === 'view' && !fps && !dashboard && !tour && !location.hash.startsWith('#tour')
  useEffect(() => {
    if (!active) return
    let off = false
    let stop: (() => void) | null = null
    void Promise.all([import('@/scene/follow'), import('@/scene/People')]).then(([f, P]) => {
      if (off) return
      stop = f.startFollow(() => followed(P.peopleDebug.persons), () => 0, followStairs)
    })
    return () => {
      off = true
      stop?.()
    }
  }, [active])
}
