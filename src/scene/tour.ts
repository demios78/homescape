import { create } from 'zustand'
import type { Outfit } from './baseOutfits'

/**
 * The routine tour (development, #tour in the address bar, src/dev/Tour.tsx): while a step is set, People.tsx takes the
 * night, the clock, the water and her spot from here instead of HA, so every routine can be shown one after another.
 * `night` is the nightwear she changes into (null: a different one each night). Holds no three code.
 */
export type TourStep = 'sleep' | 'wake' | 'tub' | 'shower' | 'wash' | 'read'

export const useTour = create<{ step: TourStep | null; night: Outfit | null; setStep: (step: TourStep | null) => void; setNight: (night: Outfit | null) => void }>((set) => ({
  step: null,
  night: null,
  setStep: (step) => set({ step }),
  setNight: (night) => set({ night }),
}))
