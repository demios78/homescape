import { useEffect } from 'react'
import { useLayout } from '@/model/layoutStore'
import { isWoman, useView } from '@/scene/camera'
import { useTour } from '@/scene/tour'

/**
 * The People panel's Follow (useView.follow): in View the camera keeps the realistic woman centered (whoever wears one of her
 * outfits; else person 1), with the routine tour's follow camera (scene/follow.ts, loaded on demand: it holds three code).
 * It pauses while Edit, the walk, the Dashboard or the routine tour is open (the setting stays). When she takes the stairs
 * to another floor, the view switches there once she is a third of the way along them.
 */
export function usePersonFollow() {
  const follow = useView((s) => s.follow)
  const people = useView((s) => s.people)
  const fps = useView((s) => s.fps)
  const dashboard = useView((s) => s.dashboard)
  const mode = useLayout((s) => s.mode)
  const tour = useTour((s) => s.step)
  const active = follow && people && mode === 'view' && !fps && !dashboard && !tour && !location.hash.startsWith('#tour')
  useEffect(() => {
    if (!active) return
    let off = false
    let stop: (() => void) | null = null
    void Promise.all([import('@/scene/follow'), import('@/scene/People')]).then(([f, P]) => {
      if (off) return
      const who = () => {
        const v = useView.getState()
        const slot = Math.max(0, v.outfits.slice(0, v.residents).findIndex(isWoman))
        const ps = P.peopleDebug.persons
        return ps.find((p) => p.slot === slot) ?? ps[0] ?? null
      }
      stop = f.startFollow(who, () => 0, (me) => {
        const L = useLayout.getState()
        if (me.stairsTo && me.stairsTo !== L.levelId && me.stairsDone >= 1 / 3) L.setLevel(me.stairsTo)
      })
    })
    return () => {
      off = true
      stop?.()
    }
  }, [active])
}
