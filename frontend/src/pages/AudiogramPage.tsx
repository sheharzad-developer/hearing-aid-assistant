import { ArrowRight, ChevronLeft, ChevronRight, FlaskConical, Info, Search } from 'lucide-react'
import { useContext, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, toApiError, type ApiRequestError } from '../api/client'
import type { AudiogramResponse, PredictionResponse } from '../api/types'
import { AudiogramChart, AudiogramLegend, LegendSymbol } from '../components/AudiogramChart'
import { AudiogramHelp } from '../components/AudiogramHelp'
import { ReportDownloadButton } from '../components/ReportDownloadButton'
import { AppStatusContext } from '../context/AppStatus'
import { buildReportModel, type ReportPrediction } from '../lib/report'
import { Badge, Button, Card, CardHeader, ErrorState, LoadingBlock, PageIntro } from '../components/ui'
import { cx } from '../lib/cx'
import { useAsync } from '../hooks/useAsync'
import { buildSeries, type SeriesKey } from '../lib/audiogram'
import { AC_FREQUENCIES, formatHz } from '../lib/features'
import { fmt, fmtPct } from '../lib/format'

type Ear = 'right' | 'left'

function EarPanel({ data, ear }: { data: AudiogramResponse; ear: Ear }) {
  const e = data[ear]
  const lookup = (points: { frequency_hz: number; db_hl: number }[], hz: number) =>
    points.find((p) => p.frequency_hz === hz)?.db_hl
  const cell = (v: number | undefined) =>
    v === undefined ? (
      <span className="text-navy-500" title="Not measured">
        —<span className="sr-only">Not measured</span>
      </span>
    ) : (
      <span className="text-navy-950">{v}</span>
    )
  const name = ear === 'right' ? 'Right ear' : 'Left ear'
  return (
    <Card>
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-navy-950">
          <LegendSymbol series={ear === 'right' ? 'rightAC' : 'leftAC'} />
          {name}
        </h2>
        <span className="text-xs text-navy-500">dB HL</span>
      </header>
      <div className="grid grid-cols-[1fr_auto] gap-x-5">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{name}: measured thresholds in dB HL</caption>
          <thead>
            <tr className="text-right text-[11px] font-semibold tracking-[0.06em] text-navy-500 uppercase">
              <th scope="col" className="py-2 pl-5 text-left font-semibold">
                Hz
              </th>
              <th scope="col" className="py-2 font-semibold">
                AC
              </th>
              <th scope="col" className="py-2 font-semibold">
                BC
              </th>
            </tr>
          </thead>
          <tbody className="text-right">
            {AC_FREQUENCIES.map((hz) => (
              <tr key={hz} className="border-t border-line">
                <th scope="row" className="py-1.5 pl-5 text-left font-medium text-navy-600">
                  {formatHz(hz)}
                </th>
                <td className="py-1.5">{cell(lookup(e.air_conduction, hz))}</td>
                <td className="py-1.5">{cell(lookup(e.bone_conduction, hz))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="space-y-2.5 border-l border-line py-2 pr-5 pl-4 text-sm">
          {[
            ['AC PTA', `${fmt(e.ac_pta, 0)} dB`],
            ['BC PTA', `${fmt(e.bc_pta, 0)} dB`],
            ['SRT', `${fmt(e.speech_reception_threshold, 0)} dB`],
            ['MCL', `${fmt(e.most_comfortable_level, 0)} dB`],
            ['Speech discr.', fmtPct(e.speech_discrimination_pct)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[11px] font-medium text-navy-500">{label}</dt>
              <dd className="font-semibold text-navy-950 tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="border-t border-line px-5 py-2.5 text-xs text-navy-500">
        Coverage: AC at {e.air_conduction.length} of {AC_FREQUENCIES.length} frequencies · BC at{' '}
        {e.bone_conduction.length} of {AC_FREQUENCIES.length}
      </p>
    </Card>
  )
}

function ModelComparison({
  data,
  onResult,
}: {
  data: AudiogramResponse
  /** Reports a successful estimate so the PDF report can include it. */
  onResult?: (result: PredictionResponse) => void
}) {
  const [result, setResult] = useState<PredictionResponse | null>(null)
  const [error, setError] = useState<ApiRequestError | null>(null)
  const [loading, setLoading] = useState(false)

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await api.predict(data.model_input)
      setResult(next)
      onResult?.(next)
    } catch (err) {
      setError(toApiError(err))
    } finally {
      setLoading(false)
    }
  }

  const measured = data.right.speech_discrimination_pct
  return (
    <Card>
      <CardHeader
        title="Measured vs model estimate"
        icon={<FlaskConical className="size-4" />}
        description="Right ear only. The chart above shows measurements; this panel is the only place a model estimate appears."
      />
      <div className="space-y-4 px-5 py-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-lg border border-line p-4">
            <p className="text-xs font-medium text-navy-500">Measured (dataset)</p>
            <p className="mt-1 text-2xl font-semibold text-navy-950 tabular-nums">{fmtPct(measured)}</p>
          </div>
          <div className="rounded-lg border border-dashed border-accent/40 bg-accent-soft/40 p-4">
            <p className="text-xs font-medium text-accent-ink">Model estimate</p>
            <p className="mt-1 text-2xl font-semibold text-navy-950 tabular-nums">
              {result ? fmtPct(result.predicted_speech_discrimination_right_pct, 1) : '—'}
            </p>
          </div>
        </div>
        {result && (
          <p className="text-sm text-navy-700">
            Difference:{' '}
            <strong className="tabular-nums">
              {fmt(result.predicted_speech_discrimination_right_pct - measured, 1)}
            </strong>{' '}
            percentage points. {result.outside_training_range && 'Some inputs are outside the training range.'}
          </p>
        )}
        {data.used_in_model_training !== null && (
          <p className="text-xs leading-relaxed text-navy-500">
            {data.used_in_model_training
              ? 'This record was part of the training data, so the estimate is likely closer to the measurement than it would be for a new person.'
              : 'This record was in the holdout test set and was not used to train the model.'}
          </p>
        )}
        {error && <ErrorState error={error} title="Prediction failed" />}
        <div className="flex flex-wrap gap-2">
          {!result && (
            <Button variant="primary" onClick={run} loading={loading}>
              Estimate this record
            </Button>
          )}
          <Link
            to={`/speech-discrimination?row=${data.source_excel_row}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3.5 text-sm font-medium text-navy-800 hover:bg-canvas"
          >
            Open in prediction form <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </Card>
  )
}

/** Row number box; remounted (via key) whenever the selected row changes. */
function RowSearch({ initial, onGo }: { initial: number | undefined; onGo: (row: number) => void }) {
  const [query, setQuery] = useState(initial !== undefined ? String(initial) : '')
  const [invalid, setInvalid] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = query.trim()
    const ok = /^\d+$/.test(text) && Number(text) > 0
    setInvalid(!ok)
    if (ok) onGo(Number(text))
  }
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <div>
        <label htmlFor="row-input" className="block text-xs font-medium text-navy-600">
          Excel row
        </label>
        <input
          id="row-input"
          type="text"
          inputMode="numeric"
          value={query}
          aria-invalid={invalid}
          onChange={(e) => setQuery(e.target.value)}
          className="mt-1 h-9 w-24 rounded-lg border border-line-strong bg-white px-3 text-sm tabular-nums outline-none focus:ring-2 focus:ring-blue-100 aria-[invalid=true]:border-red-400"
        />
      </div>
      <Button type="submit">
        <Search className="size-4" aria-hidden /> Show
      </Button>
      {invalid && (
        <p role="alert" className="pb-2 text-xs text-red-700">
          Enter a whole row number.
        </p>
      )}
    </form>
  )
}

export function AudiogramPage() {
  const [params, setParams] = useSearchParams()
  const rows = useAsync(() => api.participants({ page_size: 500 }), [])
  const rowList = useMemo(() => rows.data?.items.map((r) => r.source_excel_row) ?? [], [rows.data])

  // Default: first adult record (the first rows are flagged very young participants).
  const defaultRow = useMemo(
    () => rows.data?.items.find((r) => r.age >= 18)?.source_excel_row ?? rowList[0],
    [rows.data, rowList],
  )
  const paramRow = Number(params.get('row'))
  const selected = Number.isInteger(paramRow) && paramRow > 0 ? paramRow : defaultRow

  const audiogram = useAsync(
    () => (selected === undefined ? Promise.resolve(null) : api.audiogram(selected)),
    [selected],
  )

  const index = selected !== undefined ? rowList.indexOf(selected) : -1
  const go = (row: number) => setParams({ row: String(row) })

  const data = audiogram.data
  const metadata = useContext(AppStatusContext)?.metadata ?? null
  // The latest model estimate, tagged with its row; the report ignores it for any other record.
  const [prediction, setPrediction] = useState<ReportPrediction | null>(null)
  const series = data ? buildSeries(data) : []
  // Hidden series persist across records so a single ear can be compared from row to row.
  const [hidden, setHidden] = useState<ReadonlySet<SeriesKey>>(new Set())
  const toggleSeries = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  // Chart controls derived from the hidden-series set (the single source of truth).
  const earHidden = (ear: Ear) => hidden.has(`${ear}AC`) && hidden.has(`${ear}BC`)
  const earView: 'both' | Ear =
    earHidden('left') && !earHidden('right') ? 'right' : earHidden('right') && !earHidden('left') ? 'left' : 'both'
  const bcVisible = !(hidden.has('rightBC') && hidden.has('leftBC'))
  const setEarView = (view: 'both' | Ear) => {
    const next = new Set<SeriesKey>()
    for (const ear of ['right', 'left'] as const) {
      if (view !== 'both' && view !== ear) {
        next.add(`${ear}AC`)
        next.add(`${ear}BC`)
      } else if (!bcVisible) next.add(`${ear}BC`)
    }
    setHidden(next)
  }
  const setBcVisible = (visible: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev)
      for (const ear of ['right', 'left'] as const) {
        if (visible && !next.has(`${ear}AC`)) next.delete(`${ear}BC`)
        if (!visible) next.add(`${ear}BC`)
      }
      return next
    })

  return (
    <>
      <PageIntro
        eyebrow="Audiogram"
        title="Pure Tone Audiogram"
        actions={
          <div className="flex items-end gap-1.5">
            <RowSearch key={selected ?? 'none'} initial={selected} onGo={go} />
            <Button
              variant="secondary"
              aria-label="Previous record"
              disabled={index <= 0}
              onClick={() => go(rowList[index - 1])}
              className="px-2.5"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="secondary"
              aria-label="Next record"
              disabled={index < 0 || index >= rowList.length - 1}
              onClick={() => go(rowList[index + 1])}
              className="px-2.5"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        }
      >
        Explore measured air and bone conduction thresholds across hearing frequencies.
      </PageIntro>

      {rows.error && <ErrorState error={rows.error} onRetry={rows.reload} title="Could not load the record list" />}
      {audiogram.loading && <LoadingBlock label="Loading audiogram…" />}
      {audiogram.error && (
        <ErrorState error={audiogram.error} onRetry={audiogram.reload} title="Could not load this record" />
      )}

      {data && !audiogram.loading && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[10px] border border-line bg-white px-5 py-3.5 shadow-card">
            <div>
              <p className="text-[11px] font-medium text-navy-500">Excel source row</p>
              <p className="text-lg leading-tight font-semibold text-navy-950 tabular-nums">{data.source_excel_row}</p>
            </div>
            <div className="h-8 w-px bg-line" aria-hidden />
            <div>
              <p className="text-[11px] font-medium text-navy-500">Age</p>
              <p className="text-lg leading-tight font-semibold text-navy-950 tabular-nums">{fmt(data.age, 0)} yrs</p>
            </div>
            <div className="h-8 w-px bg-line" aria-hidden />
            <div>
              <p className="text-[11px] font-medium text-navy-500">Speech discrimination R / L</p>
              <p className="text-lg leading-tight font-semibold text-navy-950 tabular-nums">
                {fmtPct(data.right.speech_discrimination_pct)} / {fmtPct(data.left.speech_discrimination_pct)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <Badge tone="teal">Measured data</Badge>
              {data.used_in_model_training !== null && (
                <Badge>{data.used_in_model_training ? 'In training set' : 'In holdout set'}</Badge>
              )}
              {rowList.length > 0 && (
                <span className="text-xs text-navy-500 tabular-nums">
                  Record {index + 1} of {rowList.length}
                </span>
              )}
            </div>
            <ReportDownloadButton
              getModel={() =>
                buildReportModel({
                  data,
                  prediction,
                  rmse: metadata?.primary_performance.RMSE_mean,
                  limitations: metadata?.limitations,
                })
              }
            />
          </div>

          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div className="space-y-6">
              <Card>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                  <h2 className="text-[15px] font-semibold text-navy-950">Thresholds by frequency</h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      role="group"
                      aria-label="Ears shown"
                      className="inline-flex rounded-lg bg-canvas p-0.5 ring-1 ring-line ring-inset"
                    >
                      {(['both', 'right', 'left'] as const).map((view) => (
                        <button
                          key={view}
                          type="button"
                          aria-pressed={earView === view}
                          onClick={() => setEarView(view)}
                          className={cx(
                            'rounded-md px-3 py-1 text-[13px] font-medium capitalize transition-colors',
                            earView === view
                              ? 'bg-white text-navy-950 shadow-sm ring-1 ring-line'
                              : 'text-navy-600 hover:text-navy-900',
                          )}
                        >
                          {view === 'both' ? 'Both' : view}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-navy-700">
                      <input
                        type="checkbox"
                        checked={bcVisible}
                        onChange={(e) => setBcVisible(e.target.checked)}
                        className="size-4 rounded border-line-strong accent-[var(--color-brand)]"
                      />
                      Bone conduction
                    </label>
                  </div>
                </header>
                <div className="px-2 pt-4 sm:px-4">
                  <AudiogramChart
                    data={data}
                    hidden={hidden}
                    height={440}
                    ariaLabel={`Audiogram for Excel row ${data.source_excel_row}`}
                  />
                </div>
                <div className="space-y-2.5 border-t border-line px-5 py-4">
                  <AudiogramLegend series={series} hidden={hidden} onToggle={toggleSeries} />
                  <p className="text-xs text-navy-500">
                    Select a legend item to show or hide it.
                    {hidden.size > 0 && (
                      <>
                        {' '}
                        <button
                          type="button"
                          onClick={() => setHidden(new Set())}
                          className="font-medium text-accent-ink hover:underline"
                        >
                          Show all
                        </button>
                      </>
                    )}
                  </p>
                  <p className="flex gap-2 text-xs leading-relaxed text-navy-500">
                    <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    Frequencies are spaced by octave (logarithmic). Lower on the chart means worse hearing. Bone
                    conduction was not measured at {data.bone_conduction_not_measured_hz.join(' or ')} Hz, so nothing is
                    drawn there.
                  </p>
                </div>
              </Card>
              <AudiogramHelp boneNotMeasuredHz={data.bone_conduction_not_measured_hz} />
              {/* keyed by row so a previous record's estimate is never shown for a new one */}
              <ModelComparison
                key={data.source_excel_row}
                data={data}
                onResult={(result) => setPrediction({ row: data.source_excel_row, result })}
              />
            </div>

            <div className="space-y-6">
              <EarPanel data={data} ear="right" />
              <EarPanel data={data} ear="left" />
              <p className="px-1 text-xs leading-relaxed text-navy-500">
                PTA = pure-tone average of 500, 1000 and 2000 Hz. SRT = speech reception threshold. MCL = most
                comfortable level. — = not measured.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
