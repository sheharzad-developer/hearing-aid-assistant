import { ChevronLeft, ChevronRight, Filter, ShieldCheck, X } from 'lucide-react'
import { Fragment, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { ParticipantQuery } from '../api/types'
import { Button, Card, ErrorState, LoadingBlock, PageIntro } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { fmt } from '../lib/format'

const PAGE_SIZES = [10, 25, 50, 100]
const INTEGER = /^\d+$/
const DECIMAL = /^\d+(?:\.\d+)?$/

interface Filters {
  excelRow: string
  minAge: string
  maxAge: string
}

const EMPTY: Filters = { excelRow: '', minAge: '', maxAge: '' }

function validateFilters(f: Filters): { query: ParticipantQuery; error: string | null } {
  const query: ParticipantQuery = {}
  if (f.excelRow.trim()) {
    if (!INTEGER.test(f.excelRow.trim())) return { query, error: 'Excel row must be a whole number.' }
    query.excel_row = Number(f.excelRow)
  }
  for (const [key, label, value] of [
    ['min_age', 'Minimum age', f.minAge],
    ['max_age', 'Maximum age', f.maxAge],
  ] as const) {
    if (!value.trim()) continue
    if (!DECIMAL.test(value.trim()) || Number(value) > 120)
      return { query, error: `${label} must be a number from 0 to 120.` }
    query[key] = Number(value)
  }
  if (query.min_age !== undefined && query.max_age !== undefined && query.min_age > query.max_age)
    return { query, error: 'Minimum age must not be greater than maximum age.' }
  return { query, error: null }
}

/** Measured score with a small 0–100 bar so low scores stand out when scanning. */
function ScoreCell({ value }: { value: number }) {
  const width = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0
  return (
    <span className="flex items-center gap-2.5">
      <span className="w-8 text-right">{fmt(value, 0)}</span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className="block h-full rounded-full bg-navy-400" style={{ width: `${width}%` }} />
      </span>
    </span>
  )
}

export function DatasetPage() {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [applied, setApplied] = useState<ParticipantQuery>({})
  const [filterError, setFilterError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  const { data, error, loading, reload } = useAsync(
    () => api.participants({ ...applied, page, page_size: pageSize }),
    [applied, page, pageSize],
  )

  const apply = (e: FormEvent) => {
    e.preventDefault()
    const { query, error: err } = validateFilters(draft)
    setFilterError(err)
    if (err) return
    setApplied(query)
    setPage(1)
  }

  const reset = () => {
    setDraft(EMPTY)
    setApplied({})
    setFilterError(null)
    setPage(1)
  }

  const input = (id: keyof Filters, label: string, placeholder: string, width = 'w-full sm:w-28') => (
    <div className="min-w-0">
      <label htmlFor={`filter-${id}`} className="block text-[13px] font-medium text-navy-800">
        {label}
      </label>
      <input
        id={`filter-${id}`}
        type="text"
        inputMode="numeric"
        placeholder={placeholder}
        value={draft[id]}
        onChange={(e) => setDraft({ ...draft, [id]: e.target.value })}
        className={`mt-1 h-9 ${width} rounded-lg border border-line-strong px-3 text-sm tabular-nums outline-none placeholder:text-navy-400 focus:ring-2 focus:ring-blue-100`}
      />
    </div>
  )

  return (
    <>
      <PageIntro eyebrow="Dataset Explorer" title="Explore the dataset">
        Browse the validated, measured records. Select a row to open its audiogram.
      </PageIntro>

      <div className="mb-6 flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-[13px] leading-relaxed text-navy-700 shadow-card">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-ink" aria-hidden />
        <p>
          These are anonymized observations from a published research dataset. There are no names or participant IDs, so
          records can&rsquo;t be linked to individuals &mdash; and it can&rsquo;t be confirmed that every row is a
          different person. The <strong>Excel row</strong> is only the record&rsquo;s position in the source
          spreadsheet.
        </p>
      </div>

      <Card>
        <form
          onSubmit={apply}
          className="grid grid-cols-3 items-end gap-3 border-b border-line px-5 py-4 sm:flex sm:flex-wrap"
        >
          {input('excelRow', 'Excel row', 'e.g. 120')}
          {input('minAge', 'Min age', '0')}
          {input('maxAge', 'Max age', '120')}
          <div className="col-span-3 flex items-end gap-2 sm:contents">
            <Button type="submit" variant="primary">
              <Filter className="size-4" aria-hidden /> Apply
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              <X className="size-4" aria-hidden /> Reset
            </Button>
            <div className="ml-auto">
              <label htmlFor="page-size" className="block text-[13px] font-medium text-navy-800">
                Rows per page
              </label>
              <select
                id="page-size"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setPage(1)
                }}
                className="mt-1 h-9 rounded-lg border border-line-strong bg-white px-2 text-sm"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {filterError && (
            <p role="alert" className="col-span-3 w-full text-sm text-red-700">
              {filterError}
            </p>
          )}
        </form>

        {error && (
          <div className="p-5">
            <ErrorState error={error} onRetry={reload} title="Could not load records" />
          </div>
        )}
        {loading && !data && <LoadingBlock label="Loading records…" />}

        {data && (
          <>
            <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
              <table className="w-full min-w-[860px] text-sm">
                <caption className="sr-only">
                  Dataset records. Thresholds in dB HL, speech discrimination in percent.
                </caption>
                <thead>
                  <tr className="text-xs font-medium text-navy-500">
                    <th
                      rowSpan={2}
                      scope="col"
                      className="sticky left-0 z-[1] w-24 min-w-24 bg-white border-b border-line px-5 py-2 text-left align-bottom font-medium"
                    >
                      Excel row
                    </th>
                    <th
                      rowSpan={2}
                      scope="col"
                      className="sticky left-24 z-[1] bg-white shadow-[inset_-1px_0_0_var(--color-line)] border-b border-line px-3 py-2 text-right align-bottom font-medium"
                    >
                      Age
                    </th>
                    <th
                      colSpan={3}
                      scope="colgroup"
                      className="border-l border-line px-3 pt-2.5 text-left font-semibold text-navy-800"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-ear-right" aria-hidden /> Right ear
                      </span>
                    </th>
                    <th
                      colSpan={3}
                      scope="colgroup"
                      className="border-l border-line px-3 pt-2.5 text-left font-semibold text-navy-800"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full bg-ear-left" aria-hidden /> Left ear
                      </span>
                    </th>
                  </tr>
                  <tr className="border-b border-line text-right text-xs font-medium text-navy-500">
                    {(['right', 'left'] as const).map((ear) => (
                      <Fragment key={ear}>
                        <th
                          scope="col"
                          className="border-l border-line px-3 pb-2 pt-1 font-medium"
                          title="Air-conduction pure-tone average, 500/1000/2000 Hz"
                        >
                          AC PTA <span className="font-normal text-navy-500">dB HL</span>
                        </th>
                        <th
                          scope="col"
                          className="px-3 pb-2 pt-1 font-medium"
                          title="Bone-conduction pure-tone average, 500/1000/2000 Hz"
                        >
                          BC PTA <span className="font-normal text-navy-500">dB HL</span>
                        </th>
                        <th scope="col" className="px-3 pb-2 pt-1 text-left font-medium">
                          Speech discr. <span className="font-normal text-navy-500">%</span>
                        </th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((r) => (
                    <tr
                      key={r.source_excel_row}
                      tabIndex={0}
                      onClick={() => navigate(`/audiogram?row=${r.source_excel_row}`)}
                      onKeyDown={(e) => e.key === 'Enter' && navigate(`/audiogram?row=${r.source_excel_row}`)}
                      className="group cursor-pointer tabular-nums text-navy-800 hover:bg-accent-soft focus:bg-accent-soft focus:outline-none"
                      title="Open audiogram"
                    >
                      <td className="sticky left-0 z-[1] w-24 min-w-24 bg-white group-hover:bg-accent-soft group-focus:bg-accent-soft px-5 py-2.5">
                        <span className="inline-flex items-center gap-1 font-medium text-accent-ink">
                          {r.source_excel_row}
                          <ChevronRight
                            className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
                            aria-hidden
                          />
                        </span>
                      </td>
                      <td className="sticky left-24 z-[1] bg-white shadow-[inset_-1px_0_0_var(--color-line)] group-hover:bg-accent-soft group-focus:bg-accent-soft px-3 py-2.5 text-right">
                        {fmt(r.age, 0)}
                      </td>
                      <td className="border-l border-line px-3 py-2.5 text-right">{fmt(r.ac_pta_right, 0)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(r.bc_pta_right, 0)}</td>
                      <td className="px-3 py-2.5">
                        <ScoreCell value={r.speech_discrimination_right_pct} />
                      </td>
                      <td className="border-l border-line px-3 py-2.5 text-right">{fmt(r.ac_pta_left, 0)}</td>
                      <td className="px-3 py-2.5 text-right">{fmt(r.bc_pta_left, 0)}</td>
                      <td className="px-3 py-2.5">
                        <ScoreCell value={r.speech_discrimination_left_pct} />
                      </td>
                    </tr>
                  ))}
                  {data.items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-navy-500">
                        No records match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-navy-600">
              <p>
                {data.total} record{data.total === 1 ? '' : 's'} · page {data.page} of {data.total_pages}
              </p>
              <div className="flex gap-1">
                <Button variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft className="size-4" aria-hidden /> Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={page >= data.total_pages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  )
}
