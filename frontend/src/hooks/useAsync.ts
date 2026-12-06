import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError, toApiError } from '../api/client'

export interface AsyncState<T> {
  data: T | null
  error: ApiRequestError | null
  loading: boolean
  reload: () => void
}

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
}

interface Settled<T> {
  request: object
  data: T | null
  error: ApiRequestError | null
}

/**
 * Run an async loader whenever `deps` change; ignores stale responses.
 *
 * `loading` is derived (the latest request has not settled yet) rather than set inside the effect, so state is
 * only written from promise callbacks. While a new request is in flight the previous data stays available so
 * pages can dim it instead of flashing a spinner.
 */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  // A fresh `request` identity for every distinct request: deps changed (detected during render, the
  // documented "adjust state when a prop changes" pattern) or reload() was called.
  const [tracked, setTracked] = useState({ deps, request: {} as object })
  if (!sameDeps(tracked.deps, deps)) setTracked({ deps, request: {} })
  const request = tracked.request
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const latest = useRef(request)

  useEffect(() => {
    latest.current = request
    loader().then(
      (data) => {
        if (latest.current === request) setSettled({ request, data, error: null })
      },
      (err) => {
        if (latest.current === request) setSettled({ request, data: null, error: toApiError(err) })
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  const reload = useCallback(() => setTracked((t) => ({ deps: t.deps, request: {} })), [])
  const current = settled?.request === request
  return {
    data: settled?.data ?? null,
    error: current ? settled.error : null,
    loading: !current,
    reload,
  }
}
