import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useAsync } from '../hooks/useAsync'
import { buildSeries } from '../lib/audiogram'
import { fmt, fmtPct } from '../lib/format'
import { AudiogramChart, AudiogramLegend } from './AudiogramChart'
import { Badge, Card, ErrorState, LoadingBlock } from './ui'

/** Overview preview: one dataset record's measured audiogram with a record picker. */
export default function FeaturedAudiogram() {
  const rows = useAsync(() => api.participants({ page_size: 500 }), [])
  const items = useMemo(() => rows.data?.items ?? [], [rows.data])
  // Same default as the Audiogram page: the first adult record.
  const defaultRow = useMemo(() => items.find((r) => r.age >= 18)?.source_excel_row, [items])
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked ?? defaultRow

  const audiogram = useAsync(
    () => (selected === undefined ? Promise.resolve(null) : api.audiogram(selected)),
    [selected],
  )
  const data = audiogram.data
  const index = items.findIndex((r) => r.source_excel_row === selected)

  return (
    <Card>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-navy-950">Featured audiogram</h2>
            <Badge tone="teal">Measured data</Badge>
          </div>
          <p className="text-[13px] text-navy-500">Pure-tone thresholds from one dataset record</p>
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor="featured-row" className="sr-only">
            Dataset record
          </label>
          <button
            type="button"
            aria-label="Previous record"
            disabled={index <= 0}
            onClick={() => setPicked(items[index - 1].source_excel_row)}
            className="rounded-md p-1.5 text-navy-600 hover:bg-canvas disabled:opacity-40"
          >
            <ChevronLeft className="size-4" />
          </button>
          <select
            id="featured-row"
            value={selected ?? ''}
            onChange={(e) => setPicked(Number(e.target.value))}
            disabled={!items.length}
            className="h-9 rounded-lg border border-line-strong bg-white px-2.5 text-sm text-navy-900 tabular-nums"
          >
            {items.map((r) => (
              <option key={r.source_excel_row} value={r.source_excel_row}>
                Row {r.source_excel_row} · {fmt(r.age, 0)} yrs
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next record"
            disabled={index < 0 || index >= items.length - 1}
            onClick={() => setPicked(items[index + 1].source_excel_row)}
            className="rounded-md p-1.5 text-navy-600 hover:bg-canvas disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </header>

      {(rows.error || audiogram.error) && (
        <div className="p-5">
          <ErrorState
            error={(rows.error ?? audiogram.error)!}
            onRetry={rows.error ? rows.reload : audiogram.reload}
            title="Could not load the audiogram"
          />
        </div>
      )}
      {(rows.loading || audiogram.loading) && !data && <LoadingBlock label="Loading audiogram…" />}

      {data && (
        <>
          <dl className="grid grid-cols-3 gap-4 px-5 pt-4 text-sm">
            <div>
              <dt className="text-xs text-navy-500">Age</dt>
              <dd className="font-semibold text-navy-950 tabular-nums">{fmt(data.age, 0)} yrs</dd>
            </div>
            <div>
              <dt className="text-xs text-navy-500">AC PTA right / left</dt>
              <dd className="font-semibold text-navy-950 tabular-nums">
                {fmt(data.right.ac_pta, 0)} / {fmt(data.left.ac_pta, 0)} dB
              </dd>
            </div>
            <div>
              <dt className="text-xs text-navy-500">Speech discr. right / left</dt>
              <dd className="font-semibold text-navy-950 tabular-nums">
                {fmtPct(data.right.speech_discrimination_pct)} / {fmtPct(data.left.speech_discrimination_pct)}
              </dd>
            </div>
          </dl>
          <div className={`px-2 pt-2 sm:px-3 ${audiogram.loading ? 'opacity-60' : ''}`}>
            <AudiogramChart data={data} height={380} ariaLabel={`Audiogram for Excel row ${data.source_excel_row}`} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <AudiogramLegend series={buildSeries(data)} />
            <Link
              to={`/audiogram?row=${data.source_excel_row}`}
              className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
            >
              Open in audiogram explorer <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </>
      )}
    </Card>
  )
}
