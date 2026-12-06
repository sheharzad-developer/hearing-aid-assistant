import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Database,
  Gauge,
  ShieldAlert,
  Target,
  XCircle,
} from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { AudiogramMotif } from '../components/Brand'
import { ConnectionStatus } from '../components/Layout'
import { Card, CardHeader, ErrorState, LoadingBlock, SectionLabel, StatCard } from '../components/ui'
import { useAppStatus } from '../context/AppStatus'
import { useAsync } from '../hooks/useAsync'
import { fmt } from '../lib/format'

// Recharts lives in its own chunk; keep it out of the initial bundle.
const FeaturedAudiogram = lazy(() => import('../components/FeaturedAudiogram'))
const DatasetGlance = lazy(() => import('../components/DatasetGlance'))

function Hero() {
  return (
    <section className="relative mb-7 overflow-hidden rounded-[14px] border border-line bg-white shadow-card">
      <div className="grid grid-cols-1 items-center gap-6 px-6 py-8 sm:px-8 sm:py-10 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="text-xs font-semibold tracking-[0.08em] text-teal-ink uppercase">
            Understand hearing. Explore the data. Discover the science.
          </p>
          <h1 className="mt-3 text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-navy-950 sm:text-[40px]">
            Your hearing data, clearly understood.
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-navy-500 sm:text-base">
            Explore audiograms, examine hearing measurements, and experiment with machine learning predictions.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link
              to="/audiogram"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white shadow-sm hover:bg-navy-800"
            >
              <Activity className="size-4" aria-hidden /> Explore audiograms
            </Link>
            <Link
              to="/speech-discrimination"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-white px-4 text-sm font-medium text-navy-800 hover:bg-canvas"
            >
              Try speech analysis <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="hidden lg:block">
          <AudiogramMotif className="h-auto w-full" />
        </div>
      </div>
    </section>
  )
}

function ModelPerformance() {
  const { metadata } = useAppStatus()
  if (!metadata) return null
  const cv = metadata.primary_performance
  const baseline = metadata.model_comparison.find((r) => r.is_baseline)
  const rows = [
    { label: 'MAE', value: cv.MAE_mean, std: cv.MAE_std, base: baseline?.cv_mae },
    { label: 'RMSE', value: cv.RMSE_mean, std: cv.RMSE_std, base: baseline?.cv_rmse },
  ]
  const scaleMax = Math.max(...rows.map((r) => r.base ?? r.value)) * 1.1
  return (
    <Card>
      <CardHeader
        title="Model performance"
        icon={<Target />}
        description={`${metadata.model_type} · ${cv.n_folds}-fold cross-validation`}
      />
      <div className="space-y-4 px-5 py-4">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium text-navy-800">CV {r.label}</span>
              <span className="text-navy-950 tabular-nums">
                <span className="font-semibold">{fmt(r.value, 2)}</span>{' '}
                <span className="text-navy-500">± {fmt(r.std, 2)} pts</span>
              </span>
            </div>
            <div className="mt-1.5 space-y-1" aria-hidden>
              <div className="h-1.5 rounded-full bg-canvas">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(r.value / scaleMax) * 100}%` }} />
              </div>
              {r.base !== undefined && (
                <div className="h-1.5 rounded-full bg-canvas">
                  <div
                    className="h-full rounded-full bg-line-strong"
                    style={{ width: `${(r.base / scaleMax) * 100}%` }}
                  />
                </div>
              )}
            </div>
            {r.base !== undefined && (
              <p className="mt-1 text-xs text-navy-500 tabular-nums">
                Baseline (always predicts the mean): {fmt(r.base, 2)}
              </p>
            )}
          </div>
        ))}
        <p className="text-xs leading-relaxed text-navy-500">
          These are average errors over the dataset, not a guaranteed range for any single estimate. CV R²{' '}
          {fmt(cv.R2_mean, 2)} ± {fmt(cv.R2_std, 2)}.
        </p>
      </div>
      <div className="border-t border-line px-5 py-3">
        <Link
          to="/model"
          className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
        >
          Model insights <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </Card>
  )
}

function ApiStatusCard() {
  const { health } = useAppStatus()
  const checks = health
    ? [
        { label: 'Model loaded', ok: health.model_loaded },
        { label: 'Metadata loaded', ok: health.metadata_loaded },
        { label: 'Dataset loaded', ok: health.dataset_loaded },
        { label: 'Dataset matches training data', ok: health.dataset_hash_matches_metadata === true },
      ]
    : []
  return (
    <Card>
      <CardHeader title="API status" icon={<Gauge />} action={<ConnectionStatus compact />} />
      {health ? (
        <ul className="grid grid-cols-1 gap-2 px-5 py-4 text-sm sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-navy-700">
              {c.ok ? (
                <CheckCircle2 className="size-4 text-teal-ink" aria-label="OK" />
              ) : (
                <XCircle className="size-4 text-red-600" aria-label="Problem" />
              )}
              {c.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-navy-500">
          The backend is not reachable. Start it with <code className="text-navy-800">uvicorn backend.main:app</code>.
        </p>
      )}
    </Card>
  )
}

function LimitationsPreview({ items }: { items: string[] }) {
  if (!items.length) return null
  return (
    <Card>
      <CardHeader
        title="Model limitations"
        icon={<ShieldAlert />}
        description="Read before interpreting any estimate"
      />
      <ul className="grid grid-cols-1 gap-x-8 gap-y-2.5 px-5 py-4 text-sm leading-relaxed text-navy-700 md:grid-cols-2">
        {items.slice(0, 4).map((item) => (
          <li key={item} className="flex gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
      {items.length > 4 && (
        <div className="border-t border-line px-5 py-3">
          <Link
            to="/model"
            className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
          >
            All {items.length} limitations <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      )}
    </Card>
  )
}

export function OverviewPage() {
  const { data, error, loading, reload } = useAsync(() => api.overview(), [])
  const cv = data?.cv_metrics

  return (
    <>
      <Hero />

      {loading && <LoadingBlock label="Loading overview…" />}
      {error && <ErrorState error={error} onRetry={reload} title="Could not load the overview" />}

      {data && (
        <div className="space-y-7">
          <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Dataset records"
              value={data.total_records}
              icon={<Database />}
              tone="accent"
              hint={
                data.raw_records !== null
                  ? `${data.raw_records} in the source file · ${data.excluded_records} exact duplicate${data.excluded_records === 1 ? '' : 's'} removed`
                  : undefined
              }
            />
            <StatCard
              label="Selected ML model"
              value={<span className="text-[22px] leading-tight">{data.model_type ?? 'Unavailable'}</span>}
              icon={<BrainCircuit />}
              tone="teal"
              hint={data.runner_up_model ? `${data.runner_up_model} is a close alternative` : undefined}
            />
            <StatCard
              label="Cross-validation MAE"
              value={
                cv ? (
                  <>
                    {fmt(cv.MAE_mean, 2)} <span className="text-base font-medium text-navy-500">pts</span>
                  </>
                ) : (
                  '—'
                )
              }
              icon={<Gauge />}
              hint={cv ? `± ${fmt(cv.MAE_std, 2)} across ${cv.n_folds} folds` : 'Model metadata unavailable'}
            />
            <StatCard
              label="Cross-validation RMSE"
              value={
                cv ? (
                  <>
                    {fmt(cv.RMSE_mean, 2)} <span className="text-base font-medium text-navy-500">pts</span>
                  </>
                ) : (
                  '—'
                )
              }
              icon={<Gauge />}
              hint={cv ? `± ${fmt(cv.RMSE_std, 2)} · average error, not a per-estimate range` : undefined}
            />
          </section>

          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Suspense
              fallback={
                <Card>
                  <LoadingBlock label="Loading audiogram…" />
                </Card>
              }
            >
              <FeaturedAudiogram />
            </Suspense>
            <div className="space-y-6">
              <ModelPerformance />
              <ApiStatusCard />
            </div>
          </div>

          <LimitationsPreview items={data.limitations} />

          <section aria-labelledby="explore-heading">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <SectionLabel>Explore the data</SectionLabel>
                <h2 id="explore-heading" className="mt-1 text-lg font-semibold tracking-[-0.01em] text-navy-950">
                  What the dataset looks like
                </h2>
              </div>
              <Link
                to="/dataset"
                className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
              >
                Dataset explorer <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            <Suspense
              fallback={
                <Card>
                  <LoadingBlock label="Loading charts…" />
                </Card>
              }
            >
              <DatasetGlance />
            </Suspense>
          </section>
        </div>
      )}
    </>
  )
}
