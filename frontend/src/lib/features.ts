// Human-readable labels for the model's feature names. The feature LIST and
// ORDER always come from the backend metadata; this only maps names to labels.

export const AC_FREQUENCIES = [250, 500, 1000, 2000, 4000, 8000] as const

export function featureKind(name: string): 'age' | 'ac' | 'bc' | 'other' {
  if (name === 'Age') return 'age'
  if (name.startsWith('AC_')) return 'ac'
  if (name.startsWith('BC_')) return 'bc'
  return 'other'
}

export function featureFrequency(name: string): number | null {
  const match = /^(?:AC|BC)_(\d+)_/.exec(name)
  return match ? Number(match[1]) : null
}

export function formatHz(hz: number): string {
  return hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`
}

export function featureLabel(name: string): string {
  const kind = featureKind(name)
  const hz = featureFrequency(name)
  if (kind === 'age') return 'Age'
  if (kind === 'ac' && hz) return `Air conduction · ${formatHz(hz)}`
  if (kind === 'bc' && hz) return `Bone conduction · ${formatHz(hz)}`
  return name
}

export function featureUnit(name: string): string {
  return featureKind(name) === 'age' ? 'years' : 'dB HL'
}
