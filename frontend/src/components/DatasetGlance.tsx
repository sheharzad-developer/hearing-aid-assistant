import { BarChart3 } from 'lucide-react'
import { useMemo } from 'react'
import { api } from '../api/client'
import { useAsync } from '../hooks/useAsync'
import { fmt } from '../lib/format'
import { AGE_BINS, histogram, SPEECH_BINS } from '../lib/distribution'
import { DistributionChart } from './DistributionChart'
import { Card, CardHeader, ErrorState, LoadingBlock } from './ui'

/** Distributions computed from the actual dataset records served by the API. */
export default function DatasetGlance() {
  const { data, error, loading, reload } = useAsync(() => api.participants({ page: 1, page_size: 500 }), [])

  const summary = useMemo(() => {
    if (!data) return null
    const speech = data.items.map((r) => r.speech_discrimination_right_pct)
    const ages = data.items.map((r) => r.age)
    const atCeiling = speech.filter((v) => v === 100).length
    const below50 = speech.filter((v) => v < 50).length
    return {
      n: data.items.length,
      complete: data.items.length === data.total,
      speechBins: histogram(speech, SPEECH_BINS),
      ageBins: histogram(ages, AGE_BINS),
      atCeiling,
      below50,
      minAge: Math.min(...ages),
      maxAge: Math.max(...ages),
    }
  }, [data])

  return (
    <Card>
      <CardHeader
        title="Dataset at a glance"
        icon={<BarChart3 className="size-4" />}
        description={
          summary ? `All ${summary.n} records · measured values, not model output` : 'Measured values, not model output'
        }
      />
      {loading && <LoadingBlock label="Loading records…" />}
      {error && (
        <div className="p-5">
          <ErrorState error={error} onRetry={reload} title="Could not load the records" />
        </div>
      )}
      {summary && (
        <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <section className="px-5 py-4">
            <h3 className="text-sm font-semibold text-navy-900">Right-ear speech discrimination</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-navy-500">
              <span className="font-semibold text-navy-800 tabular-nums">
                {Math.round((summary.atCeiling / summary.n) * 100)}%
              </span>{' '}
              of records score 100% (the test ceiling); only{' '}
              <span className="font-semibold text-navy-800 tabular-nums">{summary.below50}</span> are below 50%. The
              model has little data to learn low scores from.
            </p>
            <div className="mt-3">
              <DistributionChart
                bins={summary.speechBins}
                unit="%"
                xLabel="Score (%)"
                ariaLabel="Number of records by right-ear speech discrimination score"
              />
            </div>
          </section>
          <section className="px-5 py-4">
            <h3 className="text-sm font-semibold text-navy-900">Age</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-navy-500">
              Ages range from <span className="font-semibold text-navy-800 tabular-nums">{fmt(summary.minAge, 0)}</span>{' '}
              to <span className="font-semibold text-navy-800 tabular-nums">{fmt(summary.maxAge, 0)}</span> years.
              Estimates are less reliable for age groups with few records.
            </p>
            <div className="mt-3">
              <DistributionChart
                bins={summary.ageBins}
                unit=" yrs"
                xLabel="Age (years, by decade)"
                ariaLabel="Number of records by age group"
                tickFormatter={(label) => label.split('–')[0]}
              />
            </div>
          </section>
        </div>
      )}
      {summary && !summary.complete && (
        <p className="border-t border-line px-5 py-2.5 text-xs text-amber-800">
          Showing the first {summary.n} of {data!.total} records.
        </p>
      )}
    </Card>
  )
}
