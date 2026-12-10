import type { AudiogramResponse, EarAudiogram, PredictionResponse, ThresholdPoint } from '../api/types'
import { BC_MASKING_NOTE, buildSeries, type AudiogramSeries } from './audiogram'
import { disclaimerText } from './disclaimer'
import { AC_FREQUENCIES, formatHz } from './features'

/**
 * Builds the content of the downloadable PDF report from data the app already has. Nothing is calculated
 * here: thresholds and PTA values come from the API as-is, the plotted series from buildSeries(), and the
 * disclaimer from disclaimerText(). Rendering lives in reportPdf.ts.
 */

export const APP_NAME = 'Hearing Assistant'
export const REPORT_TITLE = 'Audiogram report'
/** Printed wherever a value is absent from the record. Never 0, never an estimate. */
export const NOT_MEASURED = 'Not measured'

/** A model estimate, tagged with the record it was made for so it can never be attached to another one. */
export interface ReportPrediction {
  row: number
  result: PredictionResponse
}

export interface EarReport {
  ear: 'right' | 'left'
  title: string
  /** One row per audiogram frequency; absent values are NOT_MEASURED. */
  thresholds: { frequency: string; air: string; bone: string }[]
  /** Measured summary values from the dataset (PTA, SRT, MCL, speech discrimination). */
  summary: { label: string; value: string }[]
  coverage: string
}

export interface PredictionSection {
  heading: string
  measured: string
  estimate: string
  difference: string
  notes: string[]
  limitations: string[]
}

export interface ReportModel {
  appName: string
  title: string
  generatedAt: string
  fileName: string
  record: { label: string; value: string }[]
  recordNote: string
  series: AudiogramSeries[]
  chartNotes: string[]
  ears: EarReport[]
  ptaNote: string
  prediction: PredictionSection | null
  howToRead: { heading: string; text: string }[]
  disclaimer: string
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const db = (v: unknown) => (isNumber(v) ? `${v} dB HL` : NOT_MEASURED)
const pct = (v: unknown, digits = 0) => (isNumber(v) ? `${v.toFixed(digits)}%` : NOT_MEASURED)
const joinAnd = (items: readonly (string | number)[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

function lookup(points: ThresholdPoint[], hz: number): number | undefined {
  const v = points.find((p) => p.frequency_hz === hz)?.db_hl
  return isNumber(v) ? v : undefined
}

function earReport(ear: 'right' | 'left', e: EarAudiogram): EarReport {
  const cell = (v: number | undefined) => (v === undefined ? NOT_MEASURED : String(v))
  const measuredAc = AC_FREQUENCIES.filter((hz) => lookup(e.air_conduction, hz) !== undefined).length
  const measuredBc = AC_FREQUENCIES.filter((hz) => lookup(e.bone_conduction, hz) !== undefined).length
  return {
    ear,
    title: ear === 'right' ? 'Right ear' : 'Left ear',
    thresholds: AC_FREQUENCIES.map((hz) => ({
      frequency: formatHz(hz),
      air: cell(lookup(e.air_conduction, hz)),
      bone: cell(lookup(e.bone_conduction, hz)),
    })),
    summary: [
      { label: 'Air-conduction PTA', value: db(e.ac_pta) },
      { label: 'Bone-conduction PTA', value: db(e.bc_pta) },
      { label: 'Speech reception threshold (SRT)', value: db(e.speech_reception_threshold) },
      { label: 'Most comfortable level (MCL)', value: db(e.most_comfortable_level) },
      { label: 'Speech discrimination (measured)', value: pct(e.speech_discrimination_pct) },
    ],
    coverage: `Air conduction measured at ${measuredAc} of ${AC_FREQUENCIES.length} frequencies; bone conduction at ${measuredBc} of ${AC_FREQUENCIES.length}.`,
  }
}

function predictionSection(
  data: AudiogramResponse,
  { result }: ReportPrediction,
  limitations: readonly string[],
): PredictionSection {
  const measured = data.right.speech_discrimination_pct
  const estimate = result.predicted_speech_discrimination_right_pct
  const notes = [
    'This is a model estimate, not a measurement. The measured score above comes from the dataset.',
    'The model estimates the right ear only, from right-ear thresholds and age.',
    `Model: ${result.model_type}. Cross-validation RMSE is approximately ${result.cv_metrics.RMSE_mean.toFixed(2)} percentage points; errors can be substantially larger for some records.`,
  ]
  if (data.used_in_model_training === true)
    notes.push(
      'This record was part of the training data, so the estimate is likely closer to the measurement than it would be for a new person.',
    )
  else if (data.used_in_model_training === false)
    notes.push('This record was in the holdout test set and was not used to train the model.')
  if (result.outside_training_range)
    notes.push(
      `Some inputs are outside the training range${
        result.outside_training_range_columns.length ? ` (${result.outside_training_range_columns.join(', ')})` : ''
      }, so the estimate is an extrapolation.`,
    )
  notes.push(...result.warnings)
  return {
    heading: 'Speech discrimination: measured vs model estimate (right ear)',
    measured: pct(measured),
    estimate: pct(estimate, 1),
    difference:
      isNumber(measured) && isNumber(estimate)
        ? `${(estimate - measured).toFixed(1)} percentage points (estimate minus measured)`
        : NOT_MEASURED,
    notes,
    limitations: [...limitations],
  }
}

function howToRead(notMeasuredBc: readonly number[]): { heading: string; text: string }[] {
  return [
    {
      heading: 'Axes',
      text: 'Across: test-tone frequency in Hz, from low pitch (250 Hz) to high pitch (8000 Hz), spaced by octave. Down: threshold in dB HL, the quietest level at which each tone was heard.',
    },
    {
      heading: 'Higher numbers are drawn lower',
      text: 'The vertical axis is inverted, with -10 dB HL at the top and 120 dB HL at the bottom. A higher threshold means a louder tone was needed, so it is drawn further down.',
    },
    {
      heading: 'Symbols',
      text: 'O (red) = right ear, air conduction. X (blue) = left ear, air conduction. [ (red) = right ear, bone conduction. ] (blue) = left ear, bone conduction.',
    },
    {
      heading: 'Pure-tone average (PTA)',
      text: 'The average of the thresholds at 500, 1000 and 2000 Hz. The values in this report are the ones stored in the source dataset; the app does not recalculate them.',
    },
    {
      heading: 'Missing measurements',
      text: `"${NOT_MEASURED}" means the value is not in the record. It is never shown as 0 or estimated, and it says nothing about hearing at that frequency.${
        notMeasuredBc.length ? ` Bone conduction was not measured at ${joinAnd(notMeasuredBc)} Hz in this dataset.` : ''
      } Where an air-conduction value is missing, the line joins the measured points either side; it is not a measurement.`,
    },
  ]
}

function formatDate(d: Date) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(d)
}

function isoDay(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function buildReportModel({
  data,
  prediction,
  rmse,
  limitations = [],
  now = new Date(),
}: {
  data: AudiogramResponse
  /** Included only when it was made for this record. */
  prediction?: ReportPrediction | null
  /** Cross-validation RMSE for the disclaimer (from model metadata), if known. */
  rmse?: number | null
  /** Model limitations from metadata, printed with the estimate. */
  limitations?: readonly string[]
  now?: Date
}): ReportModel {
  const usable = prediction && prediction.row === data.source_excel_row ? prediction : null
  const notMeasuredBc = data.bone_conduction_not_measured_hz
  const series = buildSeries(data)
  const chartNotes = [
    'All measured series are shown, whatever is hidden on screen. Points are measured values only; nothing is interpolated.',
  ]
  if (series.some((s) => s.conduction === 'bone')) chartNotes.push(BC_MASKING_NOTE)
  if (notMeasuredBc.length)
    chartNotes.push(`Bone conduction was not measured at ${joinAnd(notMeasuredBc)} Hz, so nothing is drawn there.`)

  return {
    appName: APP_NAME,
    title: REPORT_TITLE,
    generatedAt: formatDate(now),
    fileName: `hearing-assistant-audiogram-row-${data.source_excel_row}-${isoDay(now)}.pdf`,
    record: [
      { label: 'Excel source row', value: String(data.source_excel_row) },
      { label: 'Age', value: isNumber(data.age) ? `${data.age.toFixed(0)} years` : NOT_MEASURED },
      ...(data.used_in_model_training === null
        ? []
        : [{ label: 'Model data split', value: data.used_in_model_training ? 'Training set' : 'Holdout set' }]),
    ],
    recordNote:
      'Measured data from a de-identified research dataset. The dataset has no names or participant IDs, and this report adds none.',
    series,
    chartNotes,
    ears: [earReport('right', data.right), earReport('left', data.left)],
    ptaNote:
      'PTA = pure-tone average of 500, 1000 and 2000 Hz, as stored in the source dataset. SRT = speech reception threshold. MCL = most comfortable level.',
    prediction: usable ? predictionSection(data, usable, limitations) : null,
    howToRead: howToRead(notMeasuredBc),
    disclaimer: disclaimerText(rmse ?? usable?.result.cv_metrics.RMSE_mean),
  }
}
