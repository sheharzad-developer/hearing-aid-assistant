import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'
import { toApiError } from './client'

function axiosError(status?: number, data?: unknown, code = 'ERR') {
  const config = { headers: new AxiosHeaders() }
  const response = status ? { status, statusText: '', headers: {}, config, data } : undefined
  return new AxiosError('failed', code, config, {}, response as never)
}

describe('toApiError', () => {
  it('uses the backend error envelope', () => {
    const err = toApiError(
      axiosError(422, {
        error: {
          code: 'invalid_input',
          message: 'Impossible input values:',
          details: [{ field: null, message: 'Age must be between 0 and 120 years (rows [0]).' }],
        },
      }),
    )
    expect(err.status).toBe(422)
    expect(err.code).toBe('invalid_input')
    expect(err.details[0].message).toMatch(/Age must be between/)
  })

  it('explains network failures', () => {
    const err = toApiError(axiosError())
    expect(err.code).toBe('network_error')
    expect(err.message).toMatch(/backend is running/)
  })

  it('distinguishes a timeout from an unreachable backend', () => {
    const err = toApiError(axiosError(undefined, undefined, 'ECONNABORTED'))
    expect(err.code).toBe('timeout')
    expect(err.message).toMatch(/took too long/)
  })

  it('handles non-envelope HTTP errors', () => {
    expect(toApiError(axiosError(502, 'Bad gateway')).message).toBe('Request failed (HTTP 502).')
  })
})
