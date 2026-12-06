export function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toFixed(digits)
}

export function fmtDb(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${fmt(value, 0)} dB HL`
}

export function fmtPct(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? '—' : `${fmt(value, digits)}%`
}
