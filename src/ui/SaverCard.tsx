import { Minus, Play, Plus } from 'lucide-react'
import { t } from '@/i18n'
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

/** Screen saver: start it now, and its settings (tool column; on narrow screens the top bar's More menu) */
export function SaverCard({ onStart }: { onStart: () => void }) {
  const plan = useView((s) => s.plan)
  const idle = useSaver((s) => s.idle)
  return (
    <div className="grid gap-3" id="saver-card">
      <button
        type="button"
        id="saver-start"
        disabled={plan}
        title={plan ? t('Leave the plan view first') : undefined}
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
