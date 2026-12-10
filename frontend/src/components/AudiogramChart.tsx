import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useId } from 'react'
import { cx } from '../lib/cx'
import {
  AUDIOGRAM_TICKS_HZ,
  BC_MASKING_NOTE,
  DB_DOMAIN,
  DB_TICKS,
  HZ_DOMAIN,
  buildSeries,
  formatTick,
  type AudiogramInput,
  type AudiogramSeries,
  type SeriesKey,
} from '../lib/audiogram'

const RIGHT = 'var(--color-ear-right)'
const LEFT = 'var(--color-ear-left)'

// ---- Audiogram symbols ----------------------------------------------------
// Right AC: O   Left AC: X   Right BC: [ (left of point)   Left BC: ] (right of point)
// In the ASHA symbol set, [ ] denote *masked* bone conduction and < > unmasked. The dataset does not record
// whether masking was used, so the legend says so explicitly (BC_MASKING_NOTE) instead of implying either.
type Pt = { cx?: number; cy?: number; payload?: { frequency_hz?: number; db_hl?: number } }

/** Inert data-* attributes identify each drawn measurement (used by tests; no visual effect). */
const tag = (series: SeriesKey, p: Pt) => ({
  'data-series': series,
  'data-hz': p.payload?.frequency_hz,
  'data-db': p.payload?.db_hl,
})

function CircleMark(p: Pt) {
  const { cx = 0, cy = 0 } = p
  return <circle {...tag('rightAC', p)} cx={cx} cy={cy} r={6} fill="white" stroke={RIGHT} strokeWidth={2} />
}

function CrossMark(p: Pt) {
  const { cx = 0, cy = 0 } = p
  const s = 5.5
  return (
    <g {...tag('leftAC', p)} stroke={LEFT} strokeWidth={2.2} strokeLinecap="round">
      <line x1={cx - s} y1={cy - s} x2={cx + s} y2={cy + s} />
      <line x1={cx - s} y1={cy + s} x2={cx + s} y2={cy - s} />
    </g>
  )
}

function OpenBracket(p: Pt) {
  const { cx = 0, cy = 0 } = p
  const x = cx - 10
  return (
    <path
      {...tag('rightBC', p)}
      d={`M ${x + 5} ${cy - 7} H ${x} V ${cy + 7} H ${x + 5}`}
      fill="none"
      stroke={RIGHT}
      strokeWidth={2.2}
    />
  )
}

function CloseBracket(p: Pt) {
  const { cx = 0, cy = 0 } = p
  const x = cx + 10
  return (
    <path
      {...tag('leftBC', p)}
      d={`M ${x - 5} ${cy - 7} H ${x} V ${cy + 7} H ${x - 5}`}
      fill="none"
      stroke={LEFT}
      strokeWidth={2.2}
    />
  )
}

const SHAPES: Record<SeriesKey, (p: Pt) => React.JSX.Element> = {
  rightAC: CircleMark,
  leftAC: CrossMark,
  rightBC: OpenBracket,
  leftBC: CloseBracket,
}

export function LegendSymbol({ series }: { series: SeriesKey }) {
  const Shape = SHAPES[series]
  const isAir = series === 'rightAC' || series === 'leftAC'
  const color = series.startsWith('right') ? RIGHT : LEFT
  const cx = series === 'rightBC' ? 22 : series === 'leftBC' ? 6 : 14
  return (
    <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden className="shrink-0">
      {isAir && <line x1="0" y1="9" x2="28" y2="9" stroke={color} strokeWidth="1.6" />}
      <Shape cx={cx} cy={9} />
    </svg>
  )
}

interface TooltipProps {
  active?: boolean
  payload?: { name?: string; payload?: { frequency_hz: number; db_hl: number } }[]
}

function AudiogramTooltip({ active, payload }: TooltipProps) {
  const item = payload?.[0]
  if (!active || !item?.payload) return null
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-card">
      <p className="font-semibold text-navy-900">{item.name}</p>
      <p className="mt-0.5 text-navy-600 tabular-nums">
        {item.payload.frequency_hz} Hz · {item.payload.db_hl} dB HL
      </p>
    </div>
  )
}

export function AudiogramLegend({
  series,
  caption,
  hidden,
  onToggle,
}: {
  series: AudiogramSeries[]
  caption?: string
  /** Series currently hidden from the chart (interactive legend only). */
  hidden?: ReadonlySet<SeriesKey>
  /** When provided, legend items become toggle buttons. */
  onToggle?: (key: SeriesKey) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] text-navy-700">
      {series.map((s) =>
        onToggle ? (
          <button
            key={s.key}
            type="button"
            aria-pressed={!hidden?.has(s.key)}
            onClick={() => onToggle(s.key)}
            title={hidden?.has(s.key) ? `Show ${s.label}` : `Hide ${s.label}`}
            className={cx(
              'inline-flex items-center gap-2 rounded-md border px-2 py-1 transition-colors',
              hidden?.has(s.key)
                ? 'border-dashed border-line-strong text-navy-500 line-through'
                : 'border-transparent hover:border-line hover:bg-canvas',
            )}
          >
            <LegendSymbol series={s.key} />
            {s.label}
          </button>
        ) : (
          <span key={s.key} className="mr-3 inline-flex items-center gap-2">
            <LegendSymbol series={s.key} />
            {s.label}
          </span>
        ),
      )}
      {caption && <span className="text-navy-500">{caption}</span>}
      {series.some((s) => s.conduction === 'bone') && (
        <p className="basis-full text-xs leading-relaxed text-navy-500">{BC_MASKING_NOTE}</p>
      )}
    </div>
  )
}

/**
 * Pure-tone audiogram.
 * - X: frequency on a logarithmic (octave) scale - each octave is equally spaced.
 * - Y: hearing level in dB HL, inverted (better hearing at the top).
 * - Only measured points are drawn; bone conduction exists only at 500-4000 Hz.
 */
export function AudiogramChart({
  data,
  height = 400,
  ariaLabel,
  hidden,
}: {
  data: AudiogramInput
  height?: number
  ariaLabel: string
  /** Series to leave out of the plot (the data itself is unchanged). */
  hidden?: ReadonlySet<SeriesKey>
}) {
  const series = buildSeries(data).filter((s) => !hidden?.has(s.key))
  const descriptionId = useId()
  // Text alternative listing every plotted value (only measured points; nothing is interpolated).
  const description = series.length
    ? series
        .map(
          (s) => `${s.label}: ${s.points.map((p) => `${formatTick(p.frequency_hz)}Hz ${p.db_hl} dB HL`).join(', ')}.`,
        )
        .join(' ')
    : 'No series shown.'
  return (
    <div role="img" aria-label={ariaLabel} aria-describedby={descriptionId} className="w-full">
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 12, right: 20, bottom: 24, left: 4 }}>
          <CartesianGrid stroke="var(--color-line)" />
          <XAxis
            type="number"
            dataKey="frequency_hz"
            scale="log"
            domain={HZ_DOMAIN}
            ticks={AUDIOGRAM_TICKS_HZ}
            tickFormatter={formatTick}
            allowDataOverflow
            tick={{ fill: 'var(--color-navy-600)', fontSize: 12 }}
            stroke="var(--color-line-strong)"
            label={{
              value: 'Frequency (Hz)',
              position: 'insideBottom',
              offset: -14,
              fill: 'var(--color-navy-700)',
              fontSize: 12,
            }}
          />
          <YAxis
            type="number"
            dataKey="db_hl"
            reversed
            domain={DB_DOMAIN}
            ticks={DB_TICKS}
            allowDataOverflow
            width={58}
            tick={{ fill: 'var(--color-navy-600)', fontSize: 12 }}
            stroke="var(--color-line-strong)"
            label={{
              value: 'Hearing level (dB HL)',
              angle: -90,
              position: 'insideLeft',
              offset: 12,
              fill: 'var(--color-navy-700)',
              fontSize: 12,
              style: { textAnchor: 'middle' },
            }}
          />
          <Tooltip
            content={<AudiogramTooltip />}
            cursor={{ stroke: 'var(--color-line-strong)', strokeDasharray: '3 3' }}
          />
          {series.map((s) => (
            <Scatter
              key={s.key}
              name={s.label}
              data={s.points}
              line={s.conduction === 'air' ? { stroke: s.ear === 'right' ? RIGHT : LEFT, strokeWidth: 1.6 } : false}
              shape={(props: unknown) => SHAPES[s.key](props as Pt)}
              isAnimationActive={false}
              legendType="none"
            />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  )
}
