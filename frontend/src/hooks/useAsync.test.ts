import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiRequestError } from '../api/client'
import { useAsync } from './useAsync'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useAsync', () => {
  it('is loading until the loader resolves, then exposes the data', async () => {
    const d = deferred<string>()
    const { result } = renderHook(() => useAsync(() => d.promise, []))
    expect(result.current).toMatchObject({ loading: true, data: null, error: null })
    await act(async () => d.resolve('ok'))
    expect(result.current).toMatchObject({ loading: false, data: 'ok', error: null })
  })

  it('exposes errors as ApiRequestError and clears data', async () => {
    const { result } = renderHook(() =>
      useAsync(() => Promise.reject(new ApiRequestError('nope', 500, 'http_error')), []),
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error?.message).toBe('nope')
    expect(result.current.data).toBeNull()
  })

  it('ignores a slow earlier response that arrives after a newer one', async () => {
    const calls: Record<number, ReturnType<typeof deferred<string>>> = { 1: deferred(), 2: deferred() }
    const { result, rerender } = renderHook(({ id }) => useAsync(() => calls[id].promise, [id]), {
      initialProps: { id: 1 },
    })
    rerender({ id: 2 })
    await act(async () => calls[2].resolve('second'))
    await act(async () => calls[1].resolve('first'))
    expect(result.current).toMatchObject({ loading: false, data: 'second' })
  })

  it('keeps previous data while a new request is in flight, and reload() refetches', async () => {
    let n = 0
    const pending: ReturnType<typeof deferred<number>>[] = []
    const { result } = renderHook(() =>
      useAsync(() => {
        const d = deferred<number>()
        pending.push(d)
        return d.promise
      }, []),
    )
    await act(async () => pending[pending.length - 1].resolve(++n))
    expect(result.current.data).toBe(1)
    act(() => result.current.reload())
    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBe(1)
    await act(async () => pending[pending.length - 1].resolve(++n))
    expect(result.current).toMatchObject({ loading: false, data: 2 })
  })
})
