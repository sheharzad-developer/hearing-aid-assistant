import { describe, expect, it } from 'vitest'
import { buildSeries, formatTick } from './audiogram'

const ac = [250, 500, 1000, 2000, 4000, 8000].map((f, i) => ({ frequency_hz: f, db_hl: 10 + i * 5 }))
const bc = [500, 1000, 2000, 4000].map((f) => ({ frequency_hz: f, db_hl: 5 }))

describe('buildSeries', () => {
  it('builds four series with only measured points', () => {
    const series = buildSeries({
      right: { air_conduction: ac, bone_conduction: bc },
      left: { air_conduction: ac, bone_conduction: bc },
    })
    expect(series.map((s) => s.key)).toEqual(['rightAC', 'leftAC', 'rightBC', 'leftBC'])
    const rightBC = series.find((s) => s.key === 'rightBC')!
    expect(rightBC.points.map((p) => p.frequency_hz)).toEqual([500, 1000, 2000, 4000])
  })

  it('never invents bone conduction at 250 or 8000 Hz', () => {
    const series = buildSeries({ right: { air_conduction: ac, bone_conduction: bc } })
    const bcFreqs = series.filter((s) => s.conduction === 'bone').flatMap((s) => s.points.map((p) => p.frequency_hz))
    expect(bcFreqs).not.toContain(250)
    expect(bcFreqs).not.toContain(8000)
  })

  it('drops missing / non-finite values instead of filling them', () => {
    const series = buildSeries({
      right: {
        air_conduction: [
          { frequency_hz: 500, db_hl: 20 },
          { frequency_hz: 1000, db_hl: Number.NaN },
          { frequency_hz: 2000, db_hl: 40 },
        ],
        bone_conduction: [],
      },
    })
    expect(series).toHaveLength(1)
    expect(series[0].points).toEqual([
      { frequency_hz: 500, db_hl: 20 },
      { frequency_hz: 2000, db_hl: 40 },
    ])
  })

  it('formats octave ticks', () => {
    expect([250, 500, 1000, 8000].map(formatTick)).toEqual(['250', '500', '1k', '8k'])
  })
})
