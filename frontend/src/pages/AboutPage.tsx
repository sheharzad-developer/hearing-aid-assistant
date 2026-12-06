import { ArrowRight, BookOpen, FlaskConical, Scale, ShieldAlert, Volume2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, PageIntro } from '../components/ui'
import { api } from '../api/client'
import type { OverviewResponse } from '../api/types'
import { useAppStatus } from '../context/AppStatus'
import { useAsync } from '../hooks/useAsync'
import { fmt } from '../lib/format'

/** Record counts come from /api/overview so this page can never drift from the loaded dataset. */
function RecordCounts({ overview, loading }: { overview: OverviewResponse | null; loading: boolean }) {
  if (overview) {
    const removed = overview.excluded_records ?? 0
    const raw = overview.raw_records
    return (
      <>
        {raw !== null && <>{raw} rows per ear; </>}
        {removed > 0 && (
          <>
            {removed} exact duplicate{removed === 1 ? '' : 's'} removed, leaving{' '}
          </>
        )}
        <strong className="font-semibold text-navy-900">{overview.total_records}</strong> records.
      </>
    )
  }
  return <>{loading ? 'Loading record counts…' : 'Record counts are unavailable because the API is not reachable.'}</>
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="py-3">
      <dt className="font-semibold text-navy-900">{name}</dt>
      <dd className="mt-1 text-navy-700">{children}</dd>
    </div>
  )
}

export function AboutPage() {
  const { metadata } = useAppStatus()
  const cv = metadata?.primary_performance
  const overview = useAsync(() => api.overview(), [])

  return (
    <>
      <PageIntro eyebrow="About" title="About Hearing Assistant">
        An educational software-engineering and machine-learning project built on a published audiology dataset.
      </PageIntro>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Audiology concepts" icon={<BookOpen className="size-4" />} />
          <dl className="divide-y divide-line px-5 text-sm leading-relaxed">
            <Term name="Air conduction (AC)">
              Hearing threshold measured through headphones. Sound travels through the outer and middle ear to the inner
              ear, so AC reflects the whole hearing pathway. Higher dB HL means quieter sounds are missed.
            </Term>
            <Term name="Bone conduction (BC)">
              Threshold measured with a small vibrator on the skull. It largely bypasses the outer and middle ear and
              mostly reflects inner-ear (sensorineural) function. In this dataset BC was measured at 500–4000 Hz only.
            </Term>
            <Term name="Pure tone average (PTA)">
              The average threshold at key speech frequencies. Here it is the mean of 500, 1000 and 2000 Hz.
            </Term>
            <Term name="Air-bone gap (ABG)">
              AC minus BC at the same frequency. A large gap suggests a conductive (outer/middle-ear) component.
            </Term>
            <Term name="Speech discrimination">
              The share of words a person repeats correctly when speech is comfortably loud. Scores here move in 4%
              steps, consistent with 25-word lists; about 60% of records score 100%.
            </Term>
            <Term name="Reading an audiogram">
              Frequency runs left to right on an octave scale; hearing level runs downward, so points lower on the chart
              mean worse hearing. Red O = right-ear AC, blue X = left-ear AC; brackets mark bone conduction.
            </Term>
          </dl>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="How the model was built" icon={<FlaskConical className="size-4" />} />
            <div className="space-y-3 px-5 py-4 text-sm leading-relaxed text-navy-700">
              <p>
                Target: right-ear speech discrimination (%). Inputs: age, right-ear AC at 250–8000 Hz and right-ear BC
                at 500–4000 Hz ({metadata?.selected_features.length ?? 11} features). The other ear&rsquo;s score, PTAs
                and speech thresholds were excluded to avoid leakage and redundancy.
              </p>
              <p>
                Five models were compared with repeated, stratified 5-fold cross-validation on the training set, with
                hyperparameters tuned inside each fold. The model with the lowest cross-validated RMSE was selected
                {metadata
                  ? ` (${metadata.model_type}${metadata.runner_up_model ? `; ${metadata.runner_up_model} was effectively tied` : ''})`
                  : ''}
                .
              </p>
              {cv && (
                <p>
                  Cross-validated performance: MAE {fmt(cv.MAE_mean, 2)}, RMSE {fmt(cv.RMSE_mean, 2)} ±{' '}
                  {fmt(cv.RMSE_std, 2)}, R² {fmt(cv.R2_mean, 2)} ± {fmt(cv.R2_std, 2)}. A single holdout split gave R²{' '}
                  {fmt(metadata?.secondary_holdout_test.R2, 2)}, but that is one favourable split and not the expected
                  performance.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Data source" icon={<Scale className="size-4" />} />
            <div className="space-y-2 px-5 py-4 text-sm leading-relaxed text-navy-700">
              <p>
                &ldquo;Audio Data&rdquo;, Mendeley Data, DOI{' '}
                <a
                  className="font-medium text-accent-ink hover:underline"
                  href="https://doi.org/10.17632/662j59nd4r.1"
                  target="_blank"
                  rel="noreferrer"
                >
                  10.17632/662j59nd4r.1
                </a>{' '}
                (CC BY 4.0). Collected at Meltem Hospital, Istanbul.{' '}
                <RecordCounts overview={overview.data} loading={overview.loading} /> There are no participant IDs, and
                the speech-test method is not documented.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title="What this is not" icon={<ShieldAlert className="size-4" />} />
            <ul className="space-y-2 px-5 py-4 text-sm text-navy-700">
              {[
                'A clinical diagnostic tool',
                'A hearing-loss screening system',
                'A hearing-aid prescription or fitting tool',
                'A replacement for an audiologist',
              ].map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-red-400" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Link
        to="/hearing-aids"
        className="group mt-6 flex items-center justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-card hover:border-accent/40"
      >
        <span className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
            <Volume2 className="size-4" aria-hidden />
          </span>
          <span>
            <span className="block font-semibold text-navy-900">Background: hearing aids</span>
            <span className="text-sm text-navy-600">
              How hearing aids work, common styles, everyday use and related devices.
            </span>
          </span>
        </span>
        <ArrowRight className="size-4 text-navy-500 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </>
  )
}
