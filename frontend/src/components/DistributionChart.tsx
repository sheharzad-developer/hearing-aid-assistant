import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Bin } from '../lib/distribution'

const BAR = 'var(--color-accent)'
const BAR_ACTIVE = 'var(--color-navy-800)'

function BinTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
  unit: string
}) {
  if (!active || !payload?.length) return null
  const bin = payload[0].payload as Bin
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-card">
      <p className="font-semibold text-navy-900">
        {bin.label}
        {unit}
      </p>
      <p className="mt-0.5 text-navy-600 tabular-nums">
        {bin.count} record{bin.count === 1 ? '' : 's'} · {(bin.share * 100).toFixed(0)}%
      </p>
    </div>
  )
}

export function DistributionChart({
  bins,
  unit,
  xLabel,
  ariaLabel,
  height = 200,
  tickFormatter,
}: {
  bins: Bin[]
  unit: string
  xLabel: string
  ariaLabel: string
  height?: number
  /** Shorten axis labels (the tooltip and the accessible table keep the full label). */
  tickFormatter?: (label: string) => string
}) {
  return (
    <figure>
      <div style={{ height }} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={bins} margin={{ top: 8, right: 4, bottom: 18, left: -6 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--color-line-strong)' }}
              tick={{ fontSize: 11, fill: 'var(--color-navy-500)' }}
              interval={0}
              tickFormatter={tickFormatter}
              label={{
                value: xLabel,
                position: 'insideBottom',
                offset: -12,
                fontSize: 11,
                fill: 'var(--color-navy-500)',
              }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: 'var(--color-navy-500)' }}
              width={40}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-accent-soft)', opacity: 0.6 }}
              content={({ active, payload }) => <BinTooltip active={active} payload={payload} unit={unit} />}
            />
            <Bar
              dataKey="count"
              fill={BAR}
              radius={[4, 4, 0, 0]}
              maxBarSize={44}
              isAnimationActive={false}
              activeBar={<Rectangle fill={BAR_ACTIVE} radius={[4, 4, 0, 0]} />}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only">
        <table>
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>
              <th>{xLabel}</th>
              <th>Records</th>
            </tr>
          </thead>
          <tbody>
            {bins.map((b) => (
              <tr key={b.label}>
                <td>
                  {b.label}
                  {unit}
                </td>
                <td>{b.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
