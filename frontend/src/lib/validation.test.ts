import { describe, expect, it } from 'vitest'
import { EXAMPLE, FEATURES, LIMITS } from '../test/fixtures'
import { validatePredictionInputs } from './validation'

const asRaw = (values: Record<string, number | string>) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)]))

describe('validatePredictionInputs', () => {
  it('accepts valid values and returns them unchanged, in feature order', () => {
    const raw = asRaw({ ...EXAMPLE, AC_500_Right: '22.5' })
    const { errors, values } = validatePredictionInputs(raw, FEATURES, LIMITS)
    expect(errors).toEqual({})
    expect(Object.keys(values!)).toEqual(FEATURES)
    expect(values!.AC_500_Right).toBe(22.5) // not rounded
    expect(values!.Age).toBe(45)
  })

  it('requires every feature', () => {
    const raw = asRaw(EXAMPLE)
    delete raw.BC_2000_Right
    raw.Age = '   '
    const { errors, values } = validatePredictionInputs(raw, FEATURES, LIMITS)
    expect(values).toBeNull()
    expect(errors.BC_2000_Right).toBe('Required')
    expect(errors.Age).toBe('Required')
  })

  it.each(['abc', 'true', 'false', 'Infinity', '-Infinity', 'NaN', '1e3', '0x10', '12,5', '5 dB', '--5'])(
    'rejects non-numeric or non-finite entry %s',
    (bad) => {
      const { errors } = validatePredictionInputs(asRaw({ ...EXAMPLE, AC_1000_Right: bad }), FEATURES, LIMITS)
      expect(errors.AC_1000_Right).toBeDefined()
    },
  )

  it.each([
    ['Age', '-1'],
    ['Age', '121'],
    ['AC_250_Right', '-15'],
    ['BC_4000_Right', '120.5'],
  ])('rejects out-of-range %s = %s', (field, value) => {
    const { errors } = validatePredictionInputs(asRaw({ ...EXAMPLE, [field]: value }), FEATURES, LIMITS)
    expect(errors[field]).toMatch(/must be/i)
  })

  it('accepts the inclusive limits', () => {
    const raw = asRaw({ ...EXAMPLE, Age: '0', AC_250_Right: '-10', BC_4000_Right: '120' })
    expect(validatePredictionInputs(raw, FEATURES, LIMITS).errors).toEqual({})
    expect(validatePredictionInputs(asRaw({ ...EXAMPLE, Age: '120' }), FEATURES, LIMITS).errors).toEqual({})
  })
})
