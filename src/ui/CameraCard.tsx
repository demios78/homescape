import { Minus, Play, Plus } from 'lucide-react'
import { t } from '@/i18n'
import { useLayout } from '@/model/layoutStore'
import { useView } from '@/scene/camera'
import { SAVER_LIMITS, startSaver, useSaver, type SaverSettings } from './screenSaver'

/** Automatic start choices (minutes, 0: off) */
const IDLE = [0, 1, 5, 15, 30]

function Row({ k, label, step, hint }: { k: keyof SaverSettings; label: string; step: number; hint?: string }) {
  const value = useSaver((s) => s[k])
  const change = useSaver((s) => s.change)
  const [lo, hi] = SAVER_LIMITS[k]
  const btn = 'grid size-8 place-items-center rounded-lg bg-surface-2 text-ink-2 hover:text-ink disabled:opacity-35 pointer-coarse:size-11'
  return (
    <div className="flex items-center gap-1.5" title={hint}>
      <span className="min-w-0 flex-1 text-[12.5px] text-ink-2">{label}</span>
      <button type="button" id={`saver-${k}-less`} className={btn} disabled={value <= lo} onClick={() => change(k, value - step)} aria-label={t('{name}: less', { name: label })}>
        <Minus size={14} />
      </button>
      <span className="w-12 text-center text-[12.5px] font-semibold tabular-nums" id={`saver-${k}`}>
        {t('{n} s', { n: value })}
      </span>
      <button type="button" id={`saver-${k}-more`} className={btn} disabled={value >= hi} onClick={() => change(k, value + step)} aria-label={t('{name}: more', { name: label })}>
        <Plus size={14} />
      </button>
    </div>
  )
}

function Switch({ id, on, set, label, hint }: { id: string; on: boolean; set: (on: boolean) => void; label: string; hint: string }) {
  return (
    <button type="button" id={id} role="switch" aria-checked={on} className="flex min-h-11 w-full items-center gap-3 text-left" onClick={() => set(!on)}>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-semibold text-ink">{label}</span>
        <span className="block text-[11px] leading-snug text-ink-3">{hint}</span>
      </span>
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-brand' : 'bg-line'}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

/**
 * Everything that moves the camera by itself (ui/autoCamera.ts): following her, jumping to what changes, and the screen saver
 * with its settings (the tool column's Camera button; on narrow screens the top bar's More menu)
 */
export function CameraCard({ onStart }: { onStart: () => void }) {
  const follow = useView((s) => s.follow)
  const jump = useView((s) => s.autoCamera)
  const people = useView((s) => s.people)
  const plan = useView((s) => s.plan)
  const view = useLayout((s) => s.mode === 'view')
  const idle = useSaver((s) => s.idle)
  return (
    <div className="grid gap-3" id="camera-card">
      <div className="grid gap-1">
        <Switch id="camera-follow" on={follow} set={useView.getState().setFollow} label={t('Follow character')} hint={follow && !people ? t('People are hidden: show them in the People panel') : t('The camera stays with her, also across floors')} />
        <Switch id="camera-jump" on={jump} set={useView.getState().setAutoCamera} label={t('Jump to what changes')} hint={t('Lights, doors, water, the vacuum and more')} />
      </div>
      <div className="h-px bg-line" />
      <span className="text-[12px] font-semibold text-ink-2">{t('Screen saver')}</span>
      <button
        type="button"
        id="saver-start"
        disabled={plan || !view}
        title={plan ? t('Leave the plan view first') : view ? undefined : t('Leave Edit first')}
        className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand text-[13px] font-semibold text-white hover:bg-brand-600 disabled:opacity-40"
        onClick={() => {
          if (startSaver(true)) onStart()
        }}
      >
        <Play size={15} />
        {t('Start screen saver')}
      </button>
      <div className="grid gap-1.5">
        <Row k="minShot" label={t('Shortest shot')} step={1} />
        <Row k="maxShot" label={t('Longest shot')} step={1} />
        <Row k="still" label={t('Show the house after')} step={5} hint={t('How long she stays still before the camera shows other parts of the house')} />
      </div>
      <div className="grid gap-1.5">
        <span className="text-[12.5px] text-ink-2">{t('Start by itself without input (minutes)')}</span>
        <div className="flex gap-1.5">
          {IDLE.map((n) => (
            <button
              key={n}
              type="button"
              id={`saver-idle-${n}`}
              aria-pressed={idle === n}
              className={`min-h-9 flex-1 rounded-lg text-[12.5px] font-semibold ${idle === n ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`}
              onClick={() => useSaver.getState().change('idle', n)}
            >
              {n || t('Off')}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-3">{t('Follows her while she moves, shows the house while she is still and goes to whatever changes. Any key, touch or mouse move ends it.')}</p>
    </div>
  )
}
