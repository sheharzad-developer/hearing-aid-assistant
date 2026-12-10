import type { ThresholdPoint } from '../api/types'

export type SeriesKey = 'rightAC' | 'leftAC' | 'rightBC' | 'leftBC'

export interface AudiogramSeries {
  key: SeriesKey
  label: string
  ear: 'right' | 'left'
  conduction: 'air' | 'bone'
  points: ThresholdPoint[]
}

export interface AudiogramInput {
  right?: { air_conduction: ThresholdPoint[]; bone_conduction: ThresholdPoint[] }
  left?: { air_conduction: ThresholdPoint[]; bone_conduction: ThresholdPoint[] }
}

/** Shown wherever bone conduction is plotted: masking is undocumented in the source dataset. */
export const BC_MASKING_NOTE =
  'Bone conduction: the dataset does not record whether masking was used. The [ ] shapes are a display choice ' +
  'and should not be read as masked (or unmasked) results.'

export const AUDIOGRAM_TICKS_HZ = [250, 500, 1000, 2000, 4000, 8000]
/** Log-scale frequency axis range: a little padding either side of 250 and 8000 Hz. */
export const HZ_DOMAIN: [number, number] = [180, 11000]
export const DB_DOMAIN: [number, number] = [-10, 120]
export const DB_TICKS = Array.from({ length: 14 }, (_, i) => -10 + i * 10)

/** Keep only real, finite measurements; never add or interpolate points. */
function measured(points: ThresholdPoint[] | undefined): ThresholdPoint[] {
  return (points ?? [])
    .filter((p) => Number.isFinite(p.frequency_hz) && Number.isFinite(p.db_hl))
    .slice()
    .sort((a, b) => a.frequency_hz - b.frequency_hz)
}

export function buildSeries(input: AudiogramInput): AudiogramSeries[] {
  const series: AudiogramSeries[] = []
  const add = (
    key: SeriesKey,
    label: string,
    ear: 'right' | 'left',
    conduction: 'air' | 'bone',
    pts?: ThresholdPoint[],
  ) => {
    const points = measured(pts)
    if (points.length) series.push({ key, label, ear, conduction, points })
  }
  add('rightAC', 'Right ear · air conduction', 'right', 'air', input.right?.air_conduction)
  add('leftAC', 'Left ear · air conduction', 'left', 'air', input.left?.air_conduction)
  add('rightBC', 'Right ear · bone conduction', 'right', 'bone', input.right?.bone_conduction)
  add('leftBC', 'Left ear · bone conduction', 'left', 'bone', input.left?.bone_conduction)
  return series
}

export function formatTick(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz)
}
