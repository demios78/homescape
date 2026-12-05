import { create } from 'zustand'
import type { RoutineKind } from '@/model/people'
import type { Outfit } from './baseOutfits'

/**
 * The routine tour (development, #tour in the address bar, src/dev/Tour.tsx): while a step is set, People.tsx takes the
 * night, the clock, the water and her spot from here instead of HA, so every routine can be shown one after another.
 * `night` is the nightwear she changes into (null: a different one each night). Holds no three code.
 */
export type TourStep = 'sleep' | 'wake' | 'tub' | 'soak' | 'shower' | 'wash' | 'read' | RoutineKind
const OWN = ['sleep', 'wake', 'tub', 'soak', 'shower', 'wash', 'read']
/** Steps whose spot comes from model/people.ts > routineSpot (the rest are her own routines in People.tsx) */
export const isRoutine = (s: TourStep | null): s is RoutineKind => s != null && !OWN.includes(s)

interface TourState {
  step: TourStep | null
  night: Outfit | null
  /** Slippers with her nightwear (she steps out of them beside the bed); off: barefoot */
  slippers: boolean
  setStep: (step: TourStep | null) => void
  setNight: (night: Outfit | null) => void
  setSlippers: (slippers: boolean) => void
}
const SLIPPERS_KEY = 'homescape-slippers'

export const useTour = create<TourState>((set) => ({
  step: null,
  night: null,
  slippers: localStorage.getItem(SLIPPERS_KEY) !== '0',
  setStep: (step) => set({ step }),
  setNight: (night) => set({ night }),
  setSlippers: (slippers) => {
    localStorage.setItem(SLIPPERS_KEY, slippers ? '1' : '0')
    set({ slippers })
  },
}))
