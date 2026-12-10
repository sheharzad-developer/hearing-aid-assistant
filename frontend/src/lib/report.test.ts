import { describe, expect, it } from 'vitest'
import type { AudiogramResponse } from '../api/types'
import { audiogram, PREDICTION } from '../test/fixtures'
import { BC_MASKING_NOTE } from './audiogram'
import { disclaimerText } from './disclaimer'
import { buildReportModel, NOT_MEASURED } from './report'

const NOW = new Date(2026, 11, 8, 12, 0)

/** Every string in the model, for content checks. */
function allText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(allText).join('\n')
  if (value && typeof value === 'object') return Object.values(value).map(allText).join('\n')
  return ''
}

describe('buildReportModel', () => {
  it('has the app name, title, generation date and a dated file name', () => {
    const m = buildReportModel({ data: audiogram(7), now: NOW })
    expect(m.appName).toBe('Hearing Assistant')
    expect(m.title).toBe('Audiogram report')
    expect(m.generatedAt).toContain('8 December 2026')
    expect(m.fileName).toBe('hearing-assistant-audiogram-row-7-2026-12-08.pdf')
  })

  it('identifies the record only by dataset fields, with no invented personal details', () => {
    const m = buildReportModel({ data: audiogram(7, 40), now: NOW })
    expect(m.record).toEqual([
      { label: 'Excel source row', value: '7' },
      { label: 'Age', value: '40 years' },
      { label: 'Model data split', value: 'Training set' },
    ])
    expect(allText(m)).not.toMatch(/\b(name|patient|gender|sex|date of birth)\s*:/i)
  })

  it('lists every audiogram frequency for both ears, with measured air and bone values', () => {
    const [right, left] = buildReportModel({ data: audiogram(7), now: NOW }).ears
    expect(right.title).toBe('Right ear')
    expect(left.title).toBe('Left ear')
    expect(right.thresholds.map((r) => r.frequency)).toEqual(['250 Hz', '500 Hz', '1 kHz', '2 kHz', '4 kHz', '8 kHz'])
    expect(right.thresholds[1]).toEqual({ frequency: '500 Hz', air: '20', bone: '10' })
    expect(left.thresholds[4]).toEqual({ frequency: '4 kHz', air: '45', bone: '30' })
  })

  it('marks missing measurements as "Not measured", never 0 or an estimate', () => {
    const [right, left] = buildReportModel({ data: audiogram(7), now: NOW }).ears
    // Fixture: right AC at 4000 Hz is absent; BC is absent at 250 and 8000 Hz in both ears.
    expect(right.thresholds[4].air).toBe(NOT_MEASURED)
    for (const ear of [right, left]) {
      expect(ear.thresholds[0].bone).toBe(NOT_MEASURED)
      expect(ear.thresholds[5].bone).toBe(NOT_MEASURED)
      for (const row of ear.thresholds) {
        expect(row.air).not.toBe('0')
        expect(row.bone).not.toBe('0')
      }
    }
    expect(right.coverage).toBe('Air conduction measured at 5 of 6 frequencies; bone conduction at 4 of 6.')
  })

  it('treats non-finite values from the API as missing rather than plotting or printing them', () => {
    const data: AudiogramResponse = audiogram(7)
    data.right.air_conduction = [...data.right.air_conduction, { frequency_hz: 4000, db_hl: Number.NaN }]
    data.left.ac_pta = Number.NaN
    const m = buildReportModel({ data, now: NOW })
    expect(m.ears[0].thresholds[4].air).toBe(NOT_MEASURED)
    expect(m.series.find((s) => s.key === 'rightAC')!.points.map((p) => p.frequency_hz)).not.toContain(4000)
    expect(m.ears[1].summary[0]).toEqual({ label: 'Air-conduction PTA', value: NOT_MEASURED })
  })

  it('uses the PTA values from the API unchanged (no recalculation)', () => {
    const data = audiogram(7)
    // Deliberately not the mean of 500/1000/2000 Hz, so a recalculation would be caught.
    data.right.ac_pta = 31
    data.right.bc_pta = 17
    const [right] = buildReportModel({ data, now: NOW }).ears
    expect(right.summary.slice(0, 2)).toEqual([
      { label: 'Air-conduction PTA', value: '31 dB HL' },
      { label: 'Bone-conduction PTA', value: '17 dB HL' },
    ])
  })

  it('plots only measured points, from the shared buildSeries', () => {
    const m = buildReportModel({ data: audiogram(7), now: NOW })
    expect(m.series.map((s) => s.key)).toEqual(['rightAC', 'leftAC', 'rightBC', 'leftBC'])
    expect(m.series[0].points.map((p) => p.frequency_hz)).toEqual([250, 500, 1000, 2000, 8000])
    expect(m.chartNotes).toContain(BC_MASKING_NOTE)
    expect(m.chartNotes.join(' ')).toContain('not measured at 250 and 8000 Hz')
  })

  it('leaves the prediction out when no estimate has been made', () => {
    const m = buildReportModel({ data: audiogram(7), now: NOW })
    expect(m.prediction).toBeNull()
    expect(allText(m)).not.toMatch(/model estimate/i)
  })

  it('never attaches an estimate made for a different record', () => {
    const m = buildReportModel({ data: audiogram(7), prediction: { row: 8, result: PREDICTION }, now: NOW })
    expect(m.prediction).toBeNull()
  })

  it('keeps the measured score and the model estimate separate and labelled', () => {
    const m = buildReportModel({
      data: audiogram(7),
      prediction: { row: 7, result: PREDICTION },
      limitations: ['Limitation A', 'Limitation B'],
      now: NOW,
    })
    const p = m.prediction!
    expect(p.measured).toBe('92%')
    expect(p.estimate).toBe('97.6%')
    expect(p.difference).toBe('5.6 percentage points (estimate minus measured)')
    expect(p.notes[0]).toMatch(/model estimate, not a measurement/)
    expect(p.notes.join(' ')).toMatch(/right ear only/)
    expect(p.notes.join(' ')).toMatch(/part of the training data/)
    expect(p.limitations).toEqual(['Limitation A', 'Limitation B'])
    // The estimate never leaks into the measured tables.
    expect(allText(m.ears)).not.toContain('97.6')
    expect(m.ears[0].summary[4]).toEqual({ label: 'Speech discrimination (measured)', value: '92%' })
  })

  it('flags estimates whose inputs are outside the training range and passes on API warnings', () => {
    const result = {
      ...PREDICTION,
      outside_training_range: true,
      outside_training_range_columns: ['AC_8000_Right'],
      warnings: ['Input above training range.'],
    }
    const p = buildReportModel({ data: audiogram(7), prediction: { row: 7, result }, now: NOW }).prediction!
    expect(p.notes).toContain(
      'Some inputs are outside the training range (AC_8000_Right), so the estimate is an extrapolation.',
    )
    expect(p.notes).toContain('Input above training range.')
  })

  it('includes the standard disclaimer with the model RMSE', () => {
    expect(buildReportModel({ data: audiogram(7), rmse: 9.3412, now: NOW }).disclaimer).toBe(disclaimerText(9.3412))
    expect(buildReportModel({ data: audiogram(7), now: NOW }).disclaimer).toBe(disclaimerText(undefined))
  })

  it('explains how to read the audiogram, including PTA frequencies and missing values', () => {
    const text = allText(buildReportModel({ data: audiogram(7), now: NOW }).howToRead)
    expect(text).toContain('500, 1000 and 2000 Hz')
    expect(text).toMatch(/-10 dB HL at the top and 120 dB HL at the bottom/)
    expect(text).toContain('O (red) = right ear, air conduction')
    expect(text).toMatch(/never shown as 0 or estimated/)
  })

  it('contains no diagnostic classifications or treatment advice', () => {
    const text = allText(buildReportModel({ data: audiogram(7), prediction: { row: 7, result: PREDICTION }, now: NOW }))
    for (const word of [
      /\bmild\b/i,
      /\bmoderate\b/i,
      /\bsevere\b/i,
      /\bprofound\b/i,
      /sensorineural/i,
      /conductive hearing loss/i,
    ]) {
      expect(text).not.toMatch(word)
    }
    expect(text).not.toMatch(/\bgain\b|\bfitting\b|you should|we recommend/i)
  })
})
