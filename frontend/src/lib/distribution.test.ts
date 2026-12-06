import { describe, expect, it } from 'vitest'
import { AGE_BINS, histogram, SPEECH_BINS } from './distribution'

describe('histogram', () => {
  it('puts 100% in its own ceiling bin and counts every finite value once', () => {
    const bins = histogram([100, 100, 96, 92, 48, 50, Number.NaN], SPEECH_BINS)
    const byLabel = Object.fromEntries(bins.map((b) => [b.label, b.count]))
    expect(byLabel).toMatchObject({ '<50': 1, '50–59': 1, '90–99': 2, '100': 2 })
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(6)
    expect(bins.find((b) => b.label === '100')!.share).toBeCloseTo(2 / 6)
  })

  it('bins ages by decade with an open top bin', () => {
    const bins = histogram([1, 9, 10, 94], AGE_BINS)
    expect(bins[0].count).toBe(2)
    expect(bins[1].count).toBe(1)
    expect(bins.at(-1)!.count).toBe(1)
  })

  it('returns zero shares for empty input', () => {
    expect(histogram([], SPEECH_BINS).every((b) => b.count === 0 && b.share === 0)).toBe(true)
  })
})
