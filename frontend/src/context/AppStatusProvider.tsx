import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api/client'
import type { HealthResponse, ModelMetadata } from '../api/types'
import { AppStatusContext, type ConnectionState } from './AppStatus'

const POLL_MS = 15000

/** Polls /api/health and keeps the model metadata available app-wide. */
export function AppStatusProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<ConnectionState>('checking')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [metadata, setMetadata] = useState<ModelMetadata | null>(null)
  const metadataRef = useRef<ModelMetadata | null>(null)

  // State is only updated from promise callbacks, i.e. after the network responds.
  const onHealth = useCallback((h: HealthResponse) => {
    setHealth(h)
    setConnection(h.status === 'ok' ? 'connected' : 'degraded')
    if (!h.metadata_loaded) {
      metadataRef.current = null
      setMetadata(null)
    } else if (!metadataRef.current) {
      // Metadata only changes when the model is retrained, so fetch it once.
      api.metadata().then(
        (m) => {
          metadataRef.current = m
          setMetadata(m)
        },
        () => setMetadata(null),
      )
    }
  }, [])

  const onOffline = useCallback(() => {
    setHealth(null)
    setConnection('offline')
  }, [])

  const refresh = useCallback(() => {
    api.health().then(onHealth, onOffline)
  }, [onHealth, onOffline])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  return (
    <AppStatusContext.Provider value={{ connection, health, metadata, refresh }}>{children}</AppStatusContext.Provider>
  )
}
