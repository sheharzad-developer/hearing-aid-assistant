import { AlertTriangle, Calculator, Ear, LineChart, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiRequestError, toApiError } from '../api/client'
import type { PredictionResponse, ThresholdPoint } from '../api/types'
import { AudiogramChart, AudiogramLegend } from '../components/AudiogramChart'
import { PredictionForm } from '../components/PredictionForm'
import { Badge, Card, CardHeader, ErrorState, LoadingBlock, PageIntro } from '../components/ui'
import { useAppStatus } from '../context/AppStatus'
import { useAsync } from '../hooks/useAsync'
import { buildSeries } from '../lib/audiogram'
import { featureFrequency, featureKind, featureLabel } from '../lib/features'
import { fmt } from '../lib/format'
import { validatePredictionInputs } from '../lib/validation'

function ResultPanel({
  result,
  error,
  loading,
  stale,
}: {
  result: PredictionResponse | null
  error: ApiRequestError | null
  loading: boolean
  stale: boolean
}) {
  if (loading) return <LoadingBlock label="Running the model…" />
  if (error)
    return (
      <div className="p-5">
        <ErrorState error={error} title="Prediction not possible" />
      </div>
    )
  if (!result)
    return (
      <div className="px-5 py-10 text-center text-sm text-navy-500">
        Enter the values and select <strong className="font-medium text-navy-700">Estimate</strong> to see the
        model&rsquo;s educational estimate here.
      </div>
    )

  const cv = result.cv_metrics
  const pct = Math.max(0, Math.min(100, result.predicted_speech_discrimination_right_pct))
  return (
    <div className="space-y-5 px-5 py-5">
      {stale && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-navy-700"
        >
          <RefreshCw className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          The inputs have changed since this estimate. Select Estimate again to update it.
        </div>
      )}
      <div className="flex items-center gap-5">
        {/* Percentage ring: the arc length is the estimate on a 0–100% scale (no error band is implied). */}
        <div className="relative size-32 shrink-0" aria-hidden>
          <svg viewBox="0 0 120 120" className="size-full -rotate-90">
            <circle cx="60" cy="60" r="52" fill="none" stroke="var(--color-line)" strokeWidth="10" />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${pct} 100`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[11px] font-medium text-navy-500">0–100%</span>
            <span className="text-[11px] font-medium text-navy-500">scale</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-medium text-navy-600">Estimated right-ear speech discrimination</p>
            <Badge tone="accent">Model estimate</Badge>
          </div>
          <p className="mt-1.5 text-[44px] leading-none font-semibold tracking-[-0.03em] text-navy-950 tabular-nums">
            {fmt(result.predicted_speech_discrimination_right_pct, 1)}
            <span className="ml-1 text-2xl font-medium text-navy-500">%</span>
          </p>
          <p className="mt-2 text-xs leading-relaxed text-navy-500">
            {result.model_type} · educational estimate, not a measurement or diagnosis
          </p>
        </div>
      </div>

      {result.outside_training_range && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4" aria-hidden /> Outside the training range
          </p>
          <p className="mt-1">
            {result.outside_training_range_columns.map(featureLabel).join(', ')}{' '}
            {result.outside_training_range_columns.length > 1 ? 'are' : 'is'} outside the values the model was trained
            on. The estimate is an extrapolation and is less reliable.
          </p>
          {result.warnings.map((w) => (
            <p key={w} className="mt-1 text-xs text-amber-800">
              {w}
            </p>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-line bg-canvas/60 p-4">
        <p className="text-[13px] font-semibold text-navy-800">How accurate is this?</p>
        <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-xs text-navy-500">CV MAE</dt>
            <dd className="font-semibold text-navy-900 tabular-nums">{fmt(cv.MAE_mean, 2)}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">CV RMSE</dt>
            <dd className="font-semibold text-navy-900 tabular-nums">{fmt(cv.RMSE_mean, 2)}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">CV R²</dt>
            <dd className="font-semibold text-navy-900 tabular-nums">{fmt(cv.R2_mean, 2)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-navy-600">
          On cross-validation the model was off by about {fmt(cv.MAE_mean, 1)} percentage points on average (MAE) and
          RMSE was about {fmt(cv.RMSE_mean, 1)}. These are average errors over the dataset, <strong>not</strong> a
          guaranteed range for this estimate &mdash; errors can be much larger, especially for people with low scores,
          which are rare in the data.
        </p>
      </div>
    </div>
  )
}

export function PredictionPage() {
  const { metadata, connection } = useAppStatus()
  const [params] = useSearchParams()
  const row = Number(params.get('row')) || null
  const prefill = useAsync(() => (row ? api.audiogram(row) : Promise.resolve(null)), [row])

  const [result, setResult] = useState<PredictionResponse | null>(null)
  const [error, setError] = useState<ApiRequestError | null>(null)
  const [loading, setLoading] = useState(false)
  const [stale, setStale] = useState(false)
  // Raw form text, tagged with the form instance it came from so a new pre-fill resets it.
  const [edited, setEdited] = useState<{
    formKey: string
    raw: Record<string, string>
  } | null>(null)

  const submit = async (values: Record<string, number>) => {
    setLoading(true)
    setError(null)
    setStale(false)
    try {
      setResult(await api.predict(values))
    } catch (err) {
      setResult(null)
      setError(toApiError(err))
    } finally {
      setLoading(false)
    }
  }

  const initialValues = prefill.data?.model_input
  const formKey = row && initialValues ? `row-${row}` : 'blank'
  const raw = useMemo<Record<string, string>>(() => {
    if (edited && edited.formKey === formKey) return edited.raw
    return Object.fromEntries(Object.entries(initialValues ?? {}).map(([k, v]) => [k, String(v)]))
  }, [edited, formKey, initialValues])

  // Preview of entered values (only fields that are currently valid).
  const preview = useMemo(() => {
    if (!metadata) return null
    const ac: ThresholdPoint[] = []
    const bc: ThresholdPoint[] = []
    for (const f of metadata.selected_features) {
      const kind = featureKind(f)
      if (kind !== 'ac' && kind !== 'bc') continue
      const single = validatePredictionInputs({ [f]: raw[f] ?? '' }, [f], metadata.input_limits)
      if (!single.values) continue
      const point = {
        frequency_hz: featureFrequency(f)!,
        db_hl: single.values[f],
      }
      ;(kind === 'ac' ? ac : bc).push(point)
    }
    return { right: { air_conduction: ac, bone_conduction: bc } }
  }, [raw, metadata])

  const previewSeries = preview ? buildSeries(preview) : []

  return (
    <>
      <PageIntro eyebrow="Speech Analysis" title="Speech Discrimination Analysis">
        Explore an educational machine learning estimate based on hearing measurements. Only the inputs the model uses
        are requested; this is not a hearing test.
      </PageIntro>

      {connection === 'offline' && (
        <div className="mb-6">
          <ErrorState
            title="Backend not reachable"
            error={
              new ApiRequestError(
                'Predictions need the Hearing Assistant API. Start it with `uvicorn backend.main:app --port 8000` from the hearing-assistant folder.',
                null,
                'network_error',
              )
            }
          />
        </div>
      )}
      {!metadata && connection !== 'offline' && connection !== 'checking' && (
        <p className="mb-6 text-sm text-red-700">Model metadata is unavailable, so predictions are disabled.</p>
      )}

      {metadata && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
          <div className="space-y-6 xl:col-span-3">
            <Card>
              <CardHeader
                title="Inputs"
                icon={<Calculator className="size-4" />}
                description={
                  row && prefill.data
                    ? `Pre-filled from dataset Excel row ${row}. Edit any value before estimating.`
                    : 'Thresholds in dB HL. Values are sent exactly as typed.'
                }
              />
              <div className="px-5 py-5">
                {prefill.loading && row ? (
                  <LoadingBlock label={`Loading Excel row ${row}…`} />
                ) : (
                  <>
                    {prefill.error && (
                      <div className="mb-4">
                        <ErrorState error={prefill.error} title={`Could not pre-fill from row ${row}`} />
                      </div>
                    )}
                    <PredictionForm
                      key={formKey}
                      features={metadata.selected_features}
                      limits={metadata.input_limits}
                      trainingRanges={metadata.feature_input_ranges_in_training_data}
                      initialValues={initialValues}
                      exampleValues={metadata.example_input}
                      submitting={loading}
                      disabled={connection === 'offline'}
                      onSubmit={submit}
                      onChange={(next) => {
                        setEdited({ formKey, raw: next })
                        if (result || error) setStale(true)
                      }}
                    />
                  </>
                )}
              </div>
            </Card>
            <Card>
              <CardHeader
                title="Entered thresholds"
                icon={<LineChart className="size-4" />}
                description="Right ear, as you typed them"
                action={<Badge tone="neutral">Not dataset measurements</Badge>}
              />
              <div className="px-2 pt-3 sm:px-3">
                <AudiogramChart
                  data={preview ?? {}}
                  height={280}
                  ariaLabel="Audiogram of the entered right-ear thresholds"
                />
              </div>
              <div className="border-t border-line px-5 py-3">
                {previewSeries.length ? (
                  <AudiogramLegend series={previewSeries} />
                ) : (
                  <p className="text-xs text-navy-500">Valid threshold entries appear here as you type.</p>
                )}
              </div>
            </Card>
          </div>

          <div className="space-y-6 xl:sticky xl:top-20 xl:col-span-2 xl:self-start">
            <Card>
              <CardHeader title="Result" icon={<Ear className="size-4" />} />
              <div aria-live="polite">
                <ResultPanel result={result} error={error} loading={loading} stale={stale && !!result} />
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
