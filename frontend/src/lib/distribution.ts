export interface Bin {
  label: string
  /** Inclusive lower bound. */
  min: number
  /** Inclusive upper bound. */
  max: number
  count: number
  share: number
}

/** Count finite values into the given inclusive [min, max] bins. Values that fit no bin are ignored. */
export function histogram(values: number[], edges: { label: string; min: number; max: number }[]): Bin[] {
  const finite = values.filter((v) => Number.isFinite(v))
  const bins = edges.map((e) => ({ ...e, count: 0, share: 0 }))
  for (const v of finite) {
    const bin = bins.find((b) => v >= b.min && v <= b.max)
    if (bin) bin.count += 1
  }
  const total = bins.reduce((sum, b) => sum + b.count, 0)
  for (const b of bins) b.share = total ? b.count / total : 0
  return bins
}

/** Speech discrimination bins; 100% is its own bin because it marks the test ceiling. */
export const SPEECH_BINS = [
  { label: '<50', min: 0, max: 49.999 },
  { label: '50–59', min: 50, max: 59.999 },
  { label: '60–69', min: 60, max: 69.999 },
  { label: '70–79', min: 70, max: 79.999 },
  { label: '80–89', min: 80, max: 89.999 },
  { label: '90–99', min: 90, max: 99.999 },
  { label: '100', min: 100, max: 100 },
]

export const AGE_BINS = [
  ...Array.from({ length: 9 }, (_, i) => ({ label: `${i * 10}–${i * 10 + 9}`, min: i * 10, max: i * 10 + 9.999 })),
  { label: '90+', min: 90, max: 200 },
]
