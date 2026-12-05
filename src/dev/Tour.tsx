import { ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { openDemoHome } from '@/demo/demoHomes'
import { useLayout } from '@/model/layoutStore'
import type { Outfit } from '@/scene/baseOutfits'
import { cameraApi, WOMAN_OUTFITS, useView, type WomanOutfit } from '@/scene/camera'
import { peopleDebug } from '@/scene/People'
import { useTour, type TourStep } from '@/scene/tour'

/**
 * Routine tour (development): #tour?outfit=<id> in the address bar opens the sample home upstairs with the realistic
 * woman alone. A click on a routine plays it (she gets up and dresses first when needed) and she keeps at it; "Play all"
 * runs every routine in turn. The panel also picks her day outfit and nightwear and can keep her centered on screen.
 * People.tsx reads the step (scene/tour.ts) instead of HA.
 */
type Routine = Exclude<TourStep, 'wake'>
const ROUTINES: { step: Routine; label: string }[] = [
  { step: 'sleep', label: 'Sleeping in bed' },
  { step: 'tub', label: 'Bath' },
  { step: 'shower', label: 'Shower' },
  { step: 'wash', label: 'Washing hands' },
  { step: 'read', label: 'Sitting and reading' },
]
const NIGHTWEAR: { k: Outfit | null; label: string }[] = [
  { k: null, label: 'Each night' },
  { k: 'chemise', label: 'Chemise' },
  { k: 'nightgown', label: 'Nightgown' },
  { k: 'pajamas', label: 'Pajamas' },
]
const NIGHT = ['chemise', 'nightgown', 'pajamas']
/** How long each routine shows in "Play all" once she is at it (s), and the most a step may take */
const HOLD: Record<TourStep, number> = { sleep: 12, wake: 2, tub: 12, shower: 12, wash: 10, read: 12 }
const MAX_STEP = 100
const FOLLOW_KEY = 'homescape-tour-follow'
const WALLS_KEY = 'homescape-tour-walls'
const MIN_KEY = 'homescape-tour-min'
/** Camera distance while following her: she fills a third to a half of the screen's height */
const CLOSE = 4.6

/** The steps to play a routine: up and dressed first, except for going to bed */
const stepsFor = (r: Routine): TourStep[] => (r === 'sleep' ? ['sleep'] : ['wake', r])
const ALL: TourStep[] = ROUTINES.flatMap((r) => stepsFor(r.step))

const outfitOf = (): WomanOutfit => {
  const id = new URLSearchParams(location.hash.split('?')[1] ?? '').get('outfit')
  const o = `w-${id}` as WomanOutfit
  return WOMAN_OUTFITS.includes(o) ? o : 'w-faire'
}
const hook = () => (window as unknown as { __homescape?: { setMode: (m: string) => void; focusRoom: (id: string) => void; select: (s: null) => void } }).__homescape

export default function Tour() {
  const [ready, setReady] = useState(false)
  const [queue, setQueue] = useState<{ steps: TourStep[]; at: number; all: boolean; run: number }>({ steps: ALL, at: 0, all: true, run: 0 })
  const [outfit, setOutfit] = useState(outfitOf)
  const [follow, setFollow] = useState(() => localStorage.getItem(FOLLOW_KEY) !== '0')
  // minimized to its title row (starts that way on phones)
  const [min, setMin] = useState(() => {
    const v = localStorage.getItem(MIN_KEY)
    return v ? v === '1' : window.innerWidth < 640
  })
  useEffect(() => localStorage.setItem(MIN_KEY, min ? '1' : '0'), [min])
  const setStep = useTour((s) => s.setStep)
  const night = useTour((s) => s.night)
  const setNight = useTour((s) => s.setNight)
  const slippers = useTour((s) => s.slippers)
  const setSlippers = useTour((s) => s.setSlippers)

  // the sample home upstairs (bedrooms and bathrooms), her alone, view mode
  useEffect(() => {
    let off = false
    void (async () => {
      await openDemoHome('american')
      if (off) return
      useLayout.getState().setLevel('us-lvl-1')
      const v = useView.getState()
      v.setPeople(true)
      v.setResidents(1)
      hook()?.setMode('view')
      hook()?.select(null)
      setReady(true)
    })()
    return () => {
      off = true
      setStep(null)
    }
  }, [setStep])

  // her outfit and the address
  useEffect(() => {
    useView.getState().setOutfit(0, outfit)
    history.replaceState(null, '', `#tour?outfit=${outfit.slice(2)}`)
  }, [outfit])

  // the camera: centered on her, or framing the room she is in
  const room = useRef<string | null>(null)
  useEffect(() => {
    localStorage.setItem(FOLLOW_KEY, follow ? '1' : '0')
    if (!ready) return
    room.current = null
    // following starts with a close-up from above (near enough for the roof to lift), then keeps the angle and distance;
    // meanwhile the interior walls are low so small rooms do not hide her (the setting comes back when following stops)
    let close = false
    // (the setting before is kept in storage, so a reload while following still restores it)
    if (follow) {
      if (!localStorage.getItem(WALLS_KEY)) localStorage.setItem(WALLS_KEY, useView.getState().innerWalls)
      useView.getState().setInnerWalls('low')
    }
    // following: the close-up eases in first, then the target sticks to her every frame (no lag while she walks)
    let raf = 0
    let settle = 0
    const track = () => {
      raf = requestAnimationFrame(track)
      const me = peopleDebug.persons[0]
      if (!me) return
      if (!close) {
        close = true
        settle = performance.now() + 900
        cameraApi.closeUp(me.x, 0.85, me.z, CLOSE, 0.4)
      } else if (performance.now() > settle) cameraApi.follow(me.x, 0.9, me.z, false)
    }
    const id = follow
      ? (track(), 0)
      : window.setInterval(() => {
          const me = peopleDebug.persons[0]
          if (me?.roomId && me.roomId !== room.current) {
            room.current = me.roomId
            hook()?.focusRoom(me.roomId)
          }
        }, 500)
    return () => {
      cancelAnimationFrame(raf)
      window.clearInterval(id)
      const was = localStorage.getItem(WALLS_KEY)
      if (follow && was) {
        useView.getState().setInnerWalls(was === 'low' ? 'low' : 'full')
        localStorage.removeItem(WALLS_KEY)
      }
    }
  }, [follow, ready])

  // steps: each moves on once she has been at it for a while (or took too long); the last one keeps going
  const step = queue.steps[queue.at]
  const [sub, setSub] = useState('')
  useEffect(() => {
    if (!ready || !step) return
    setStep(step)
    const start = performance.now()
    let held = 0
    const id = window.setInterval(() => {
      const me = peopleDebug.persons[0]
      const r = peopleDebug.routine
      const now = performance.now()
      const at = !me || !r ? false
        : step === 'sleep' ? me.pose === 'lie' && me.activity === 'sleep' && (!night || r.outfit === night)
        : step === 'wake' ? !r.stage && !NIGHT.includes(r.outfit) && !me.walking
        : step === 'tub' || step === 'shower' ? r.stage === 'bathe' && r.bath === step && !me.walking
        : step === 'wash' ? r.stage === 'wash' && me.activity === 'wash'
        : me.activity === 'read'
      setSub(r?.stage ? r.stage : me?.walking ? 'walking' : '')
      if (!at) held = 0
      else if (!held) held = now
      const last = queue.at >= queue.steps.length - 1
      const done = (held && now - held > HOLD[step] * 1000) || now - start > MAX_STEP * 1000
      if (done && !last) setQueue((q) => (q.run === queue.run ? { ...q, at: q.at + 1 } : q))
    }, 400)
    return () => window.clearInterval(id)
  }, [ready, step, queue.at, queue.run, queue.steps.length, night, setStep])

  const play = (steps: TourStep[], all: boolean) => setQueue((q) => ({ steps, at: 0, all, run: q.run + 1 }))
  const current: Routine | null = step === 'wake' ? (queue.steps.slice(queue.at).find((s) => s !== 'wake') as Routine | undefined) ?? null : (step ?? null)
  const SUB: Record<string, string> = {
    walking: 'walking there',
    bedChange: 'changing for bed',
    bedDress: 'changing for bed',
    wakeChange: 'getting dressed',
    wakeDress: 'getting dressed',
    change: 'into a towel',
    towel: 'to the water',
    bathe: '',
    dry: 'towel on',
    bathDress: 'getting dressed',
    bedSlippers: 'slippers off',
    bedSit: 'into bed',
    bedLie: 'into bed',
    wash: '',
  }
  const btn = (on: boolean) => `min-h-8 truncate rounded-lg px-2 text-[12px] font-semibold ${on ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`
  return (
    <div className={`glass fixed bottom-20 left-3 z-40 grid max-h-[calc(100dvh-7rem)] w-[300px] max-w-[calc(100vw-1.5rem)] gap-2.5 overflow-y-auto rounded-2xl ${min ? 'p-1.5' : 'p-3'}`} id="tour-panel">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          id="tour-min"
          aria-expanded={!min}
          title={min ? 'Show the tour panel' : 'Minimize the tour panel'}
          aria-label={min ? 'Show the tour panel' : 'Minimize the tour panel'}
          onClick={() => setMin(!min)}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 text-left text-[13px] font-semibold text-ink"
        >
          {min ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
          <span className="truncate">{min ? `Tour: ${ROUTINES.find((r) => r.step === current)?.label ?? 'idle'}` : 'Routine tour'}</span>
        </button>
        {!min && (
          <button type="button" className={btn(queue.all)} onClick={() => play(ALL, true)} id="tour-all" title="Every routine in turn">
            Play all
          </button>
        )}
      </div>
      {!min && (
        <>
      <div className="grid gap-1">
        {ROUTINES.map((r) => {
          const on = current === r.step
          const note = on ? SUB[sub] ?? '' : ''
          return (
            <button
              key={r.step}
              type="button"
              id={`tour-step-${r.step}`}
              aria-pressed={on}
              className={`flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[12.5px] font-semibold ${on ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`}
              onClick={() => play(stepsFor(r.step), false)}
            >
              <span className="truncate">{r.label}</span>
              {note && <span className="shrink-0 text-[11px] font-medium opacity-80">{note}</span>}
            </button>
          )
        })}
      </div>
      <div className="grid gap-1">
        <span className="text-[11.5px] font-semibold text-ink-3">Outfit</span>
        <div className="grid grid-cols-3 gap-1">
          {WOMAN_OUTFITS.map((o) => (
            <button key={o} type="button" id={`tour-${o}`} className={btn(o === outfit)} onClick={() => setOutfit(o)} title={o.slice(2)}>
              {o.slice(2)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-1">
        <span className="text-[11.5px] font-semibold text-ink-3">Nightwear</span>
        <div className="grid grid-cols-4 gap-1">
          {NIGHTWEAR.map((n) => (
            <button key={n.label} type="button" id={`tour-night-${n.k ?? 'auto'}`} className={btn(night === n.k)} onClick={() => setNight(n.k)} title={n.label}>
              {n.label}
            </button>
          ))}
        </div>
      </div>
      <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-semibold text-ink-2">
        Slippers with nightwear
        <input type="checkbox" id="tour-slippers" checked={slippers} onChange={(e) => setSlippers(e.target.checked)} className="size-4 accent-[var(--color-brand,#3346c4)]" />
      </label>
      <label className="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-semibold text-ink-2">
        Keep her centered
        <input type="checkbox" id="tour-follow" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="size-4 accent-[var(--color-brand,#3346c4)]" />
      </label>
        </>
      )}
    </div>
  )
}
