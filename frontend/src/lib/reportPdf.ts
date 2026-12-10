import type { jsPDF as JsPDF } from 'jspdf'
import { AUDIOGRAM_TICKS_HZ, DB_DOMAIN, DB_TICKS, HZ_DOMAIN, formatTick, type SeriesKey } from './audiogram'
import { NOT_MEASURED, type ReportModel } from './report'

/**
 * Draws a ReportModel into an A4 PDF entirely in the browser (jsPDF; no network calls). The audiogram is drawn
 * as vector graphics from the same series the on-screen chart uses, so it stays sharp and needs no screenshot.
 */

type Rgb = [number, number, number]
// Same colours as --color-ear-right / --color-ear-left and the navy text scale in index.css.
const RED: Rgb = [208, 50, 50]
const BLUE: Rgb = [31, 91, 216]
const INK: Rgb = [16, 27, 48]
const MUTED: Rgb = [84, 96, 120]
const LINE: Rgb = [214, 220, 230]
const SOFT: Rgb = [244, 246, 250]

const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 16
const CONTENT_W = PAGE_W - MARGIN * 2
const FOOTER_H = 12
const PT = 0.3528 // mm per point

/**
 * The built-in PDF fonts only cover Latin-1 (WinAnsi). Map the typographic characters the app uses to safe
 * equivalents so nothing is dropped or garbled (e.g. U+2212 minus would otherwise disappear from "-10").
 */
export function pdfText(s: string): string {
  return s
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\n\x20-\xFF]/g, '?')
}

class Writer {
  y = MARGIN
  readonly doc: JsPDF
  constructor(doc: JsPDF) {
    this.doc = doc
  }

  /** Start a new page if the next block would run into the footer. */
  ensure(height: number) {
    if (this.y + height > PAGE_H - MARGIN - FOOTER_H) {
      this.doc.addPage()
      this.y = MARGIN
    }
  }

  font(size: number, style: 'normal' | 'bold' = 'normal', color: Rgb = INK) {
    this.doc.setFont('helvetica', style)
    this.doc.setFontSize(size)
    this.doc.setTextColor(...color)
  }

  lineHeight(size: number) {
    return size * PT * 1.35
  }

  /** Wrapped paragraph at the cursor; breaks across pages line by line. */
  paragraph(text: string, { size = 9.5, style = 'normal', color = INK, x = MARGIN, width = CONTENT_W, gap = 2 } = {}) {
    this.font(size, style as 'normal' | 'bold', color)
    const lh = this.lineHeight(size)
    for (const line of this.doc.splitTextToSize(pdfText(text), width) as string[]) {
      this.ensure(lh)
      this.doc.text(line, x, this.y + size * PT)
      this.y += lh
    }
    this.y += gap
  }

  /** keepWith: height of the content that must stay on the same page as the heading. */
  heading(text: string, { size = 12.5, keepWith = 14 } = {}) {
    this.ensure(this.lineHeight(size) + 3.5 + keepWith)
    this.y += 2
    this.paragraph(text, { size, style: 'bold', gap: 1.5 })
  }

  bullets(items: readonly string[], size = 9) {
    for (const item of items) {
      this.font(size, 'normal', INK)
      const lines = this.doc.splitTextToSize(pdfText(item), CONTENT_W - 5) as string[]
      const lh = this.lineHeight(size)
      lines.forEach((line, i) => {
        this.ensure(lh)
        if (i === 0) this.doc.text('-', MARGIN + 1, this.y + size * PT)
        this.doc.text(line, MARGIN + 5, this.y + size * PT)
        this.y += lh
      })
      this.y += 0.8
    }
    this.y += 1.5
  }
}

// ---- Audiogram -------------------------------------------------------------------------------------------

function drawSymbol(doc: JsPDF, key: SeriesKey, x: number, y: number, size = 1.6) {
  const color = key.startsWith('right') ? RED : BLUE
  doc.setDrawColor(...color)
  doc.setLineWidth(0.45)
  if (key === 'rightAC') {
    doc.setFillColor(255, 255, 255)
    doc.circle(x, y, size, 'FD')
  } else if (key === 'leftAC') {
    doc.line(x - size, y - size, x + size, y + size)
    doc.line(x - size, y + size, x + size, y - size)
  } else {
    // [ sits left of the point, ] right of it, as on screen.
    const dir = key === 'rightBC' ? -1 : 1
    const bx = x + dir * size * 1.8
    doc.line(bx, y - size * 1.2, bx, y + size * 1.2)
    doc.line(bx, y - size * 1.2, bx - dir * size, y - size * 1.2)
    doc.line(bx, y + size * 1.2, bx - dir * size, y + size * 1.2)
  }
}

function drawAudiogram(w: Writer, model: ReportModel) {
  const { doc } = w
  const height = 92
  w.ensure(height + 24)
  const left = MARGIN + 14
  const top = w.y + 2
  const plotW = CONTENT_W - 18
  const plotH = height - 14
  const [hzMin, hzMax] = HZ_DOMAIN
  const [dbMin, dbMax] = DB_DOMAIN
  const xOf = (hz: number) => left + ((Math.log(hz) - Math.log(hzMin)) / (Math.log(hzMax) - Math.log(hzMin))) * plotW
  const yOf = (dbHl: number) => top + ((dbHl - dbMin) / (dbMax - dbMin)) * plotH // inverted: higher dB HL lower

  // Grid and tick labels.
  doc.setLineWidth(0.15)
  doc.setDrawColor(...LINE)
  w.font(7.5, 'normal', MUTED)
  for (const t of DB_TICKS) {
    doc.line(left, yOf(t), left + plotW, yOf(t))
    doc.text(pdfText(String(t)), left - 1.5, yOf(t) + 0.9, { align: 'right' })
  }
  for (const hz of AUDIOGRAM_TICKS_HZ) {
    doc.line(xOf(hz), top, xOf(hz), top + plotH)
    doc.text(formatTick(hz), xOf(hz), top + plotH + 4, { align: 'center' })
  }
  doc.setDrawColor(...MUTED)
  doc.setLineWidth(0.25)
  doc.rect(left, top, plotW, plotH, 'S')

  w.font(8, 'normal', INK)
  doc.text('Frequency (Hz)', left + plotW / 2, top + plotH + 9, { align: 'center' })
  // Rotated text ignores align, so centre it by hand: it reads bottom-to-top from its anchor.
  const yLabel = 'Hearing level (dB HL)'
  doc.text(yLabel, MARGIN + 3, top + plotH / 2 + doc.getTextWidth(yLabel) / 2, { angle: 90 })

  const inRange = (p: { frequency_hz: number; db_hl: number }) =>
    p.db_hl >= dbMin && p.db_hl <= dbMax && p.frequency_hz >= hzMin && p.frequency_hz <= hzMax
  // Air-conduction lines first (joining measured points only, as on screen), then symbols on top.
  for (const s of model.series) {
    if (s.conduction !== 'air') continue
    const pts = s.points.filter(inRange)
    doc.setDrawColor(...(s.ear === 'right' ? RED : BLUE))
    doc.setLineWidth(0.35)
    for (let i = 1; i < pts.length; i++)
      doc.line(xOf(pts[i - 1].frequency_hz), yOf(pts[i - 1].db_hl), xOf(pts[i].frequency_hz), yOf(pts[i].db_hl))
  }
  for (const s of model.series)
    for (const p of s.points.filter(inRange)) drawSymbol(doc, s.key, xOf(p.frequency_hz), yOf(p.db_hl))

  w.y = top + height
  // Legend.
  const legend: [SeriesKey, string][] = [
    ['rightAC', 'O  Right ear, air conduction'],
    ['leftAC', 'X  Left ear, air conduction'],
    ['rightBC', '[  Right ear, bone conduction'],
    ['leftBC', ']  Left ear, bone conduction'],
  ]
  const shown = new Set(model.series.map((s) => s.key))
  const colW = CONTENT_W / 2
  legend
    .filter(([key]) => shown.has(key))
    .forEach(([key, label], i) => {
      const x = MARGIN + (i % 2) * colW
      const y = w.y + Math.floor(i / 2) * 5.5
      drawSymbol(doc, key, x + 4, y + 2)
      w.font(8.5, 'normal', INK)
      doc.text(label, x + 9, y + 3)
    })
  w.y += Math.ceil(shown.size / 2) * 5.5 + 2
  for (const note of model.chartNotes) w.paragraph(note, { size: 8, color: MUTED, gap: 1 })
  w.y += 2
}

// ---- Measurements ----------------------------------------------------------------------------------------

const ROW_H = 6
/** Height of the side-by-side ear tables, so the heading can be kept on the same page. */
const EAR_TABLES_H = ROW_H * 7 + 5.5 * 5 + 22

function drawEarTables(w: Writer, model: ReportModel) {
  const { doc } = w
  const gap = 6
  const colW = (CONTENT_W - gap) / 2
  const rowH = ROW_H
  const top = w.y
  let bottom = top
  model.ears.forEach((ear, i) => {
    const x = MARGIN + i * (colW + gap)
    let y = top
    w.font(11, 'bold', INK)
    drawSymbol(doc, ear.ear === 'right' ? 'rightAC' : 'leftAC', x + 2, y + 2.6, 1.4)
    doc.text(ear.title, x + 6, y + 4)
    y += 7
    // Header.
    doc.setFillColor(...SOFT)
    doc.rect(x, y, colW, rowH, 'F')
    w.font(8, 'bold', MUTED)
    doc.text('Frequency', x + 2, y + 4.1)
    doc.text('Air (dB HL)', x + colW * 0.62, y + 4.1, { align: 'right' })
    doc.text('Bone (dB HL)', x + colW - 2, y + 4.1, { align: 'right' })
    y += rowH
    for (const row of ear.thresholds) {
      doc.setDrawColor(...LINE)
      doc.setLineWidth(0.15)
      doc.line(x, y, x + colW, y)
      w.font(9, 'normal', INK)
      doc.text(pdfText(row.frequency), x + 2, y + 4.1)
      for (const [value, rx] of [
        [row.air, x + colW * 0.62],
        [row.bone, x + colW - 2],
      ] as const) {
        const missing = value === NOT_MEASURED
        w.font(missing ? 8 : 9, missing ? 'normal' : 'bold', missing ? MUTED : INK)
        doc.text(pdfText(value), rx, y + 4.1, { align: 'right' })
      }
      y += rowH
    }
    doc.line(x, y, x + colW, y)
    y += 3
    for (const item of ear.summary) {
      w.font(8.5, 'normal', MUTED)
      doc.text(pdfText(item.label), x + 2, y + 3.5)
      w.font(9, 'bold', INK)
      doc.text(pdfText(item.value), x + colW - 2, y + 3.5, { align: 'right' })
      y += 5.5
    }
    w.font(7.5, 'normal', MUTED)
    const cov = doc.splitTextToSize(pdfText(ear.coverage), colW - 4) as string[]
    doc.text(cov, x + 2, y + 3.5)
    y += cov.length * w.lineHeight(7.5) + 3
    bottom = Math.max(bottom, y)
  })
  w.y = bottom
  w.paragraph(model.ptaNote, { size: 8, color: MUTED, gap: 3 })
}

function drawPrediction(w: Writer, model: ReportModel) {
  const p = model.prediction
  if (!p) return
  const { doc } = w
  w.heading(p.heading, { keepWith: 30 })
  const boxW = (CONTENT_W - 6) / 2
  const top = w.y
  // Measured: solid box. Estimate: dashed box, labelled as not a measurement.
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.3)
  doc.rect(MARGIN, top, boxW, 20, 'S')
  doc.setDrawColor(...MUTED)
  doc.setLineDashPattern([1.2, 1], 0)
  doc.rect(MARGIN + boxW + 6, top, boxW, 20, 'S')
  doc.setLineDashPattern([], 0)
  w.font(8, 'bold', MUTED)
  doc.text('MEASURED (DATASET)', MARGIN + 3, top + 5)
  doc.text('MODEL ESTIMATE - NOT A MEASUREMENT', MARGIN + boxW + 9, top + 5)
  w.font(16, 'bold', INK)
  doc.text(pdfText(p.measured), MARGIN + 3, top + 14)
  doc.text(pdfText(p.estimate), MARGIN + boxW + 9, top + 14)
  w.y = top + 23
  w.paragraph(`Difference: ${p.difference}.`, { size: 9 })
  w.bullets(p.notes)
  if (p.limitations.length) {
    w.paragraph('Model limitations', { size: 9.5, style: 'bold', gap: 1 })
    w.bullets(p.limitations, 8.5)
  }
}

function drawDisclaimer(w: Writer, model: ReportModel) {
  const { doc } = w
  w.font(8.5, 'normal', INK)
  const lines = doc.splitTextToSize(pdfText(model.disclaimer), CONTENT_W - 8) as string[]
  const h = lines.length * w.lineHeight(8.5) + 10
  w.ensure(h)
  doc.setFillColor(...SOFT)
  doc.setDrawColor(...LINE)
  doc.setLineWidth(0.2)
  doc.rect(MARGIN, w.y, CONTENT_W, h, 'FD')
  w.font(8.5, 'bold', INK)
  doc.text('Educational disclaimer', MARGIN + 4, w.y + 5)
  w.font(8.5, 'normal', INK)
  doc.text(lines, MARGIN + 4, w.y + 9.5)
  w.y += h + 5
}

function drawFooters(doc: JsPDF, model: ReportModel) {
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setDrawColor(...LINE)
    doc.setLineWidth(0.2)
    doc.line(MARGIN, PAGE_H - MARGIN - 4, PAGE_W - MARGIN, PAGE_H - MARGIN - 4)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...MUTED)
    doc.text(
      pdfText(`${model.appName} - ${model.title} - Educational use only, not a diagnosis`),
      MARGIN,
      PAGE_H - MARGIN,
    )
    doc.text(`Page ${i} of ${pages}`, PAGE_W - MARGIN, PAGE_H - MARGIN, { align: 'right' })
  }
}

/** Render the report into a jsPDF document (the constructor is passed in so jsPDF can be loaded lazily). */
export function renderReport(model: ReportModel, JsPDFCtor: typeof JsPDF): JsPDF {
  const doc = new JsPDFCtor({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  doc.setProperties({
    title: pdfText(`${model.appName} - ${model.title}`),
    subject: 'Educational audiogram report',
    creator: model.appName,
  })
  const w = new Writer(doc)

  w.paragraph(model.appName.toUpperCase(), { size: 9, style: 'bold', color: MUTED, gap: 0.5 })
  w.paragraph(model.title, { size: 20, style: 'bold', gap: 1 })
  w.paragraph(`Generated ${model.generatedAt}`, { size: 9, color: MUTED, gap: 3 })
  w.paragraph(model.record.map((r) => `${r.label}: ${r.value}`).join('    '), { size: 10, style: 'bold', gap: 1 })
  w.paragraph(model.recordNote, { size: 8, color: MUTED, gap: 4 })
  drawDisclaimer(w, model)

  w.heading('Audiogram (measured thresholds)', { keepWith: 118 })
  drawAudiogram(w, model)

  w.heading('Measurements', { keepWith: EAR_TABLES_H })
  drawEarTables(w, model)

  drawPrediction(w, model)

  w.heading('How to read this audiogram')
  for (const item of model.howToRead) {
    w.paragraph(item.heading, { size: 9.5, style: 'bold', gap: 0.5 })
    w.paragraph(item.text, { size: 9, gap: 2.5 })
  }
  w.y += 2
  drawDisclaimer(w, model)

  drawFooters(doc, model)
  return doc
}

/** Build the PDF in the browser and save it. jsPDF is loaded on first use to keep it out of the main bundle. */
export async function downloadReport(model: ReportModel): Promise<void> {
  const { jsPDF } = await import('jspdf')
  renderReport(model, jsPDF).save(model.fileName)
}
