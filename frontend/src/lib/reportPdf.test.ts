import { jsPDF } from 'jspdf'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { audiogram, PREDICTION } from '../test/fixtures'
import { buildReportModel } from './report'
import { pdfText, renderReport } from './reportPdf'

const NOW = new Date(2026, 11, 8, 12, 0)

/** Text strings drawn into the PDF (jsPDF writes uncompressed "(...) Tj" operators by default). */
function pdfStrings(doc: jsPDF): string[] {
  return (doc.output().match(/\((?:[^()\\]|\\.)*\) Tj/g) ?? []).map((op) =>
    op.slice(1, -4).replace(/\\([()\\])/g, '$1'),
  )
}

function render(withPrediction = false) {
  const model = buildReportModel({
    data: audiogram(7),
    prediction: withPrediction ? { row: 7, result: PREDICTION } : null,
    limitations: ['Small dataset from one hospital.'],
    now: NOW,
  })
  const doc = renderReport(model, jsPDF)
  return { model, doc, text: pdfStrings(doc).join('\n') }
}

afterEach(() => vi.restoreAllMocks())

describe('pdfText', () => {
  it('maps characters the built-in PDF fonts cannot draw', () => {
    expect(pdfText('−10 dB HL — the model’s “estimate”… a·b')).toBe('-10 dB HL - the model\'s "estimate"... a-b')
    expect(pdfText('≥ 5')).toBe('? 5')
    expect(pdfText('Café 25%')).toBe('Café 25%')
  })
})

describe('renderReport', () => {
  it('produces a valid multi-page A4 PDF with title metadata', () => {
    const { doc } = render()
    const raw = doc.output()
    expect(raw.startsWith('%PDF-')).toBe(true)
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(raw).toContain('/Title (Hearing Assistant - Audiogram report)')
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2)
    const { width, height } = doc.internal.pageSize
    expect([Math.round(width), Math.round(height)]).toEqual([210, 297])
  })

  it('contains the report header, record, chart labels, tables, guide and disclaimer', () => {
    const { text, model } = render()
    for (const s of [
      'HEARING ASSISTANT',
      'Audiogram report',
      'Generated 8 December 2026 at 12:00',
      'Excel source row: 7    Age: 40 years    Model data split: Training set',
      'Audiogram (measured thresholds)',
      'Frequency (Hz)',
      'Hearing level (dB HL)',
      '-10',
      '8k',
      'Right ear',
      'Left ear',
      'Air-conduction PTA',
      '25 dB HL',
      'How to read this audiogram',
      'Educational disclaimer',
    ])
      expect(text).toContain(s)
    // The disclaimer is printed (wrapped) at the start and the end.
    expect(text.match(/Educational disclaimer/g)).toHaveLength(2)
    expect(text.replace(/\n/g, ' ')).toContain(pdfText(model.disclaimer).slice(0, 60))
  })

  it('prints "Not measured" for every missing value and no stray zeros', () => {
    const { text } = render()
    // Right AC 4000 Hz + BC at 250 and 8000 Hz in both ears = 5 missing cells.
    expect(text.split('\n').filter((s) => s === 'Not measured')).toHaveLength(5)
    // The only "0" strings are axis tick labels (0 dB HL), never a table cell.
    expect(text.split('\n').filter((s) => s === '0')).toHaveLength(1)
  })

  it('shows a page footer on every page', () => {
    const { doc, text } = render()
    const n = doc.getNumberOfPages()
    for (let i = 1; i <= n; i++) expect(text).toContain(`Page ${i} of ${n}`)
    expect(text.match(/Educational use only, not a diagnosis/g)).toHaveLength(n)
  })

  it('omits the prediction section when there is no estimate', () => {
    const { text } = render(false)
    expect(text).not.toMatch(/MODEL ESTIMATE/)
    expect(text).not.toContain('97.6%')
  })

  it('keeps the measured score and the labelled model estimate apart', () => {
    const { text } = render(true)
    expect(text).toContain('MEASURED (DATASET)')
    expect(text).toContain('MODEL ESTIMATE - NOT A MEASUREMENT')
    expect(text).toContain('97.6%')
    expect(text).toContain('Difference: 5.6 percentage points (estimate minus measured).')
    expect(text).toContain('Model limitations')
    expect(text).toContain('Small dataset from one hospital.')
    // The estimate appears exactly once, in its own box.
    expect(text.match(/97\.6%/g)).toHaveLength(1)
  })

  it('writes only characters the PDF font can display', () => {
    const { text } = render(true)
    expect(text).not.toMatch(/[^\n\x20-\xFF]/)
    expect(text).not.toContain('?')
  })
})
