import { featureKind } from './features'

export interface InputLimits {
  age: [number, number]
  threshold_db_hl: [number, number]
}

export interface ValidationResult {
  /** Field name -> error message. Empty when everything is valid. */
  errors: Record<string, string>
  /** Parsed numbers in model feature order; only set when there are no errors. */
  values: Record<string, number> | null
}

// Plain decimal numbers only: rejects "", "abc", "true", "1e3", "Infinity", "0x10", "12,5".
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/

/**
 * Validate raw form strings before sending them to the API.
 *
 * Mirrors the backend rules (limits come from the backend metadata). Values
 * are never modified: a valid entry is converted with Number() exactly as typed,
 * with no rounding or clamping. The backend re-validates everything.
 */
export function validatePredictionInputs(
  raw: Record<string, string>,
  features: string[],
  limits: InputLimits,
): ValidationResult {
  const errors: Record<string, string> = {}
  const values: Record<string, number> = {}

  for (const name of features) {
    const text = (raw[name] ?? '').trim()
    if (text === '') {
      errors[name] = 'Required'
      continue
    }
    if (!DECIMAL.test(text)) {
      errors[name] = 'Enter a plain number (e.g. 25 or -5)'
      continue
    }
    const value = Number(text)
    if (!Number.isFinite(value)) {
      errors[name] = 'Value must be a finite number'
      continue
    }
    const [lo, hi] = featureKind(name) === 'age' ? limits.age : limits.threshold_db_hl
    if (value < lo || value > hi) {
      errors[name] = featureKind(name) === 'age' ? `Age must be ${lo}–${hi} years` : `Must be ${lo} to ${hi} dB HL`
      continue
    }
    values[name] = value
  }

  return Object.keys(errors).length ? { errors, values: null } : { errors, values }
}
