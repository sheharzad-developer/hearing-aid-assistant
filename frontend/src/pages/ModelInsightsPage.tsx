import { AlertTriangle, BarChart3, Layers, ListChecks, Ruler, Scale, SlidersHorizontal, Trophy } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ModelMetadata } from '../api/types'
import { Badge, Card, CardHeader, LoadingBlock, PageIntro, SectionLabel, StatCard } from '../components/ui'
import { cx } from '../lib/cx'
import { useAppStatus } from '../context/AppStatus'
import { featureLabel } from '../lib/features'
import { fmt } from '../lib/format'

/**
 * One horizontal bar with an optional ± spread whisker. Values are printed next to the bar
 * (direct labels), so no legend or hover is needed to read it.
 */
function BarRow({
  label,
  value,
  spread,
  max,
  display,
  tone = 'neutral',
  badge,
}: {
  label: ReactNode
  value: number
  spread?: number
  max: number
  display: string
  tone?: 'selected' | 'neutral' | 'baseline'
  badge?: ReactNode
}) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`
  const fill = { selected: 'bg-accent', neutral: 'bg-navy-400', baseline: 'bg-line-strong' }[tone]
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-x-4 py-2 text-sm sm:grid-cols-[minmax(0,14rem)_1fr_auto]">
      <div className="flex min-w-0 items-center gap-2">
        <span className={cx('truncate', tone === 'selected' ? 'font-semibold text-navy-950' : 'text-navy-700')}>
          {label}
        </span>
        {badge}
      </div>
      <div className="relative h-5" aria-hidden>
        <div className="absolute inset-y-0 left-0 w-full rounded-[3px] bg-canvas" />
        <div className={cx('absolute inset-y-0.5 left-0 rounded-r-[4px]', fill)} style={{ width: pct(value) }} />
        {spread !== undefined && spread > 0 && (
          <div
            className="absolute top-1/2 h-2.5 -translate-y-1/2 border-x-2 border-navy-700/70"
            style={{
              left: pct(Math.max(0, value - spread)),
              width: `calc(${pct(value + spread)} - ${pct(Math.max(0, value - spread))})`,
            }}
          >
            <div className="absolute top-1/2 h-0.5 w-full -translate-y-1/2 bg-navy-700/70" />
          </div>
        )}
      </div>
      <span className="w-24 text-right text-[13px] text-navy-800 tabular-nums">{display}</span>
    </div>
  )
}

function ModelComparison({ meta }: { meta: ModelMetadata }) {
  const rows = meta.model_comparison
  const max = Math.max(...rows.map((r) => r.cv_rmse + r.cv_rmse_std)) * 1.05
  return (
    <Card>
      <CardHeader
        title="Model comparison"
        icon={<Trophy />}
        description="Cross-validated RMSE in percentage points (lower is better). Whiskers show ± one standard deviation across folds."
      />
      <div className="px-5 py-3">
        {rows.map((r) => (
          <BarRow
            key={r.model}
            label={r.model}
            value={r.cv_rmse}
            spread={r.cv_rmse_std}
            max={max}
            display={`${fmt(r.cv_rmse, 2)} ± ${fmt(r.cv_rmse_std, 2)}`}
            tone={r.is_selected ? 'selected' : r.is_baseline ? 'baseline' : 'neutral'}
            badge={
              r.is_selected ? <Badge tone="accent">Selected</Badge> : r.is_baseline ? <Badge>Reference</Badge> : null
            }
          />
        ))}
      </div>
      {/* Focusable so keyboard users can scroll the table sideways on narrow screens. */}
      <div
        className="overflow-x-auto border-t border-line"
        tabIndex={0}
        role="region"
        aria-label="Cross-validation metrics by model (scrollable)"
      >
        <table className="w-full min-w-[480px] text-sm">
          <caption className="sr-only">Cross-validation metrics by model</caption>
          <thead>
            <tr className="text-right text-xs font-medium text-navy-500">
              <th scope="col" className="px-5 py-2.5 text-left font-medium">
                Model
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                CV MAE
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                CV RMSE
              </th>
              <th scope="col" className="px-5 py-2.5 font-medium">
                CV R²
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line text-right tabular-nums">
            {rows.map((r) => (
              <tr key={r.model} className={r.is_selected ? 'bg-accent-soft/50' : undefined}>
                <th scope="row" className="px-5 py-2.5 text-left font-medium text-navy-900">
                  {r.model}
                </th>
                <td className="px-3 py-2.5">{fmt(r.cv_mae, 2)}</td>
                <td className="px-3 py-2.5">{fmt(r.cv_rmse, 2)}</td>
                <td className="px-5 py-2.5">{fmt(r.cv_r2, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(meta.selection_rule || meta.selection_note) && (
        <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-navy-500">
          {meta.selection_rule}{' '}
          {meta.selection_margin_rmse !== null && meta.runner_up_model && (
            <>
              The margin over {meta.runner_up_model} is {fmt(meta.selection_margin_rmse, 2)} RMSE points.{' '}
            </>
          )}
          {meta.selection_note}
        </p>
      )}
    </Card>
  )
}

function FeatureImportanceCard({ meta }: { meta: ModelMetadata }) {
  const fi = meta.feature_importance
  if (!fi) {
    return (
      <Card>
        <CardHeader title="Feature importance" icon={<BarChart3 />} />
        <p className="px-5 py-6 text-sm text-navy-500">
          The feature-importance report is not available. Re-run training to generate it.
        </p>
      </Card>
    )
  }
  const max = Math.max(...fi.items.map((i) => i.permutation_mean + i.permutation_std)) * 1.05
  return (
    <Card>
      <CardHeader
        title="Feature importance"
        icon={<BarChart3 />}
        description={fi.method}
        action={<Badge tone="amber">{fi.model} · not the selected model</Badge>}
      />
      <div className="px-5 py-3">
        {fi.items.map((item) => (
          <BarRow
            key={item.feature}
            label={featureLabel(item.feature)}
            value={item.permutation_mean}
            spread={item.permutation_std}
            max={max}
            display={fmt(item.permutation_mean, 3)}
          />
        ))}
      </div>
      <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-navy-500">{fi.note}</p>
    </Card>
  )
}

function FeatureSets({ meta }: { meta: ModelMetadata }) {
  if (!meta.feature_set_comparison.length) return null
  return (
    <Card>
      <CardHeader
        title="Which inputs matter?"
        icon={<Layers />}
        description="Cross-validated RMSE with different feature sets"
      />
      <ul className="divide-y divide-line px-5 text-sm">
        {meta.feature_set_comparison.map((row) => (
          <li key={row.feature_set} className="flex items-baseline justify-between gap-4 py-2.5">
            <span className="text-navy-800">{row.feature_set}</span>
            <span className="shrink-0 text-navy-900 tabular-nums">
              {fmt(row.cv_rmse, 2)} <span className="text-navy-500">± {fmt(row.cv_rmse_std, 2)}</span>
            </span>
          </li>
        ))}
      </ul>
      {meta.feature_set_note && (
        <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-navy-500">{meta.feature_set_note}</p>
      )}
    </Card>
  )
}

function Holdout({ meta }: { meta: ModelMetadata }) {
  const h = meta.secondary_holdout_test
  const b = meta.holdout_baseline
  return (
    <Card>
      <CardHeader title="Holdout test (secondary)" icon={<Scale />} description="One 80/20 split, evaluated once" />
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Holdout test metrics (scrollable)">
        <table className="w-full text-sm">
          <caption className="sr-only">Holdout test metrics</caption>
          <thead>
            <tr className="text-right text-xs font-medium text-navy-500">
              <th scope="col" className="px-5 py-2.5 text-left font-medium">
                Model
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                MAE
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                RMSE
              </th>
              <th scope="col" className="px-5 py-2.5 font-medium">
                R²
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line text-right tabular-nums">
            <tr>
              <th scope="row" className="px-5 py-2.5 text-left font-medium text-navy-900">
                {meta.model_type}
              </th>
              <td className="px-3 py-2.5">{fmt(h.MAE, 2)}</td>
              <td className="px-3 py-2.5">{fmt(h.RMSE, 2)}</td>
              <td className="px-5 py-2.5">{fmt(h.R2, 2)}</td>
            </tr>
            {b && (
              <tr>
                <th scope="row" className="px-5 py-2.5 text-left font-medium text-navy-700">
                  Baseline (mean)
                </th>
                <td className="px-3 py-2.5">{fmt(b.MAE, 2)}</td>
                <td className="px-3 py-2.5">{fmt(b.RMSE, 2)}</td>
                <td className="px-5 py-2.5">{fmt(b.R2, 2)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-navy-500">
        {meta.secondary_holdout_note}
      </p>
    </Card>
  )
}

function TrainingRanges({ meta }: { meta: ModelMetadata }) {
  return (
    <Card>
      <CardHeader
        title="Training ranges"
        icon={<Ruler />}
        description="Inputs outside these ranges are flagged as extrapolation"
      />
      <ul className="divide-y divide-line px-5 text-sm">
        {meta.selected_features.map((f) => {
          const range = meta.feature_input_ranges_in_training_data[f]
          return (
            <li key={f} className="flex items-baseline justify-between gap-4 py-2">
              <span className="text-navy-800">{featureLabel(f)}</span>
              <span className="shrink-0 text-navy-900 tabular-nums">
                {range ? `${fmt(range[0], 0)} to ${fmt(range[1], 0)}` : '—'}{' '}
                <span className="text-navy-500">{f === 'Age' ? 'yrs' : 'dB HL'}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function ModelInsightsPage() {
  const { metadata: meta, connection } = useAppStatus()

  if (!meta) {
    return (
      <>
        <PageIntro eyebrow="Model Insights" title="How the model was built">
          Model comparison, performance and limitations, read from the saved model metadata.
        </PageIntro>
        {connection === 'checking' ? (
          <LoadingBlock label="Loading model metadata…" />
        ) : (
          <p className="text-sm text-red-700">Model metadata is unavailable. Start the backend to see this page.</p>
        )}
      </>
    )
  }

  const cv = meta.primary_performance
  const params = Object.entries(meta.hyperparameters)
    .map(([k, v]) => `${k.replace(/_/g, ' ')} ${String(v)}`)
    .join(' · ')

  return (
    <>
      <PageIntro eyebrow="Model Insights" title="How the model was built">
        Every number on this page is read from the saved model metadata and training reports. Cross-validation is the
        primary measure of performance; the single holdout split is shown only for reference.
      </PageIntro>

      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Selected model"
            value={<span className="text-[22px]">{meta.model_type}</span>}
            icon={<SlidersHorizontal />}
            tone="accent"
            hint={params}
          />
          <StatCard
            label="CV MAE"
            value={fmt(cv.MAE_mean, 2)}
            icon={<ListChecks />}
            hint={`± ${fmt(cv.MAE_std, 2)} percentage points`}
          />
          <StatCard
            label="CV RMSE"
            value={fmt(cv.RMSE_mean, 2)}
            icon={<ListChecks />}
            hint={`± ${fmt(cv.RMSE_std, 2)} · average error, not a per-estimate range`}
          />
          <StatCard
            label="CV R²"
            value={fmt(cv.R2_mean, 2)}
            icon={<ListChecks />}
            hint={`± ${fmt(cv.R2_std, 2)} across ${cv.n_folds} folds${meta.train_records ? ` · ${meta.train_records} training records` : ''}`}
          />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-5">
          <div className="space-y-6 xl:col-span-3">
            <ModelComparison meta={meta} />
            <FeatureImportanceCard meta={meta} />
          </div>
          <div className="space-y-6 xl:col-span-2">
            <FeatureSets meta={meta} />
            <Holdout meta={meta} />
            <TrainingRanges meta={meta} />
          </div>
        </div>

        <Card>
          <CardHeader
            title="Limitations"
            icon={<AlertTriangle />}
            description="Read these before interpreting any estimate"
          />
          <ul className="grid grid-cols-1 gap-x-8 gap-y-2.5 px-5 py-4 text-sm leading-relaxed text-navy-700 md:grid-cols-2">
            {meta.limitations.map((item) => (
              <li key={item} className="flex gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-3">
            <SectionLabel>Cross-validation method</SectionLabel>
            <p className="mt-1 text-xs leading-relaxed text-navy-500">
              {cv.description} {cv.note}
            </p>
          </div>
        </Card>
      </div>
    </>
  )
}
