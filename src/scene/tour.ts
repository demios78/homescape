import { create } from 'zustand'
import type { RoutineKind } from '@/model/people'
import type { Outfit } from './baseOutfits'

/**
 * The routine tour (development, #tour in the address bar, src/dev/Tour.tsx): while a step is set, People.tsx takes the
 * night, the clock, the water and her spot from here instead of HA, so every routine can be shown one after another.
 * `night` is the nightwear she changes into (null: a different one each night). Holds no three code.
 */
export type TourStep = 'sleep' | 'tub' | 'soak' | 'shower' | 'wash' | 'read' | 'swim' | 'hotTub' | RoutineKind
const OWN = ['sleep', 'tub', 'soak', 'shower', 'wash', 'read', 'swim', 'hotTub']
/** Steps whose spot comes from model/people.ts > routineSpot (the rest are her own routines in People.tsx) */
export const isRoutine = (s: TourStep | null): s is RoutineKind => s != null && !OWN.includes(s)

/** Her time at the pool: on a sun lounger, swimming laps, soaking in the hot tub (each in a swimsuit) */
export type PoolTime = 'lounge' | 'swim' | 'hotTub'
export const isPoolTime = (s: TourStep | null): s is PoolTime => s === 'lounge' || s === 'swim' || s === 'hotTub'

interface TourState {
  step: TourStep | null
  night: Outfit | null
  /** The swimsuit she changes into for the pool and the hot tub (null: a different one each time) */
  swimsuit: Outfit | null
  /** Outside the tour: what she is doing at the pool now (a life trigger in People.tsx: a sunny afternoon, an evening soak) */
  poolTime: PoolTime | null
  /** Slippers with her nightwear (she steps out of them beside the bed); off: barefoot */
  slippers: boolean
  /**
   * The floor her routine happens on (the tour sets it once she has finished what she was doing): the plan puts her spot
   * there and she walks over by the stairs; the viewed floor follows once she is a third of the way along them.
   */
  floor: string | null
  setStep: (step: TourStep | null) => void
  setFloor: (floor: string | null) => void
  setNight: (night: Outfit | null) => void
  setSwimsuit: (swimsuit: Outfit | null) => void
  setPoolTime: (poolTime: PoolTime | null) => void
  setSlippers: (slippers: boolean) => void
}
const SLIPPERS_KEY = 'homescape-slippers'

export const useTour = create<TourState>((set) => ({
  step: null,
  night: null,
  swimsuit: null,
  poolTime: null,
  slippers: localStorage.getItem(SLIPPERS_KEY) !== '0',
  setStep: (step) => set(step ? { step } : { step, floor: null }),
  floor: null,
  setFloor: (floor) => set({ floor }),
  setNight: (night) => set({ night }),
  setSwimsuit: (swimsuit) => set({ swimsuit }),
  setPoolTime: (poolTime) => set({ poolTime }),
  setSlippers: (slippers) => {
    localStorage.setItem(SLIPPERS_KEY, slippers ? '1' : '0')
    set({ slippers })
  },
}))
