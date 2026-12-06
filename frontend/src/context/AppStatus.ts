import { createContext, useContext } from 'react'
import type { HealthResponse, ModelMetadata } from '../api/types'

export type ConnectionState = 'checking' | 'connected' | 'degraded' | 'offline'

export interface AppStatusValue {
  connection: ConnectionState
  health: HealthResponse | null
  metadata: ModelMetadata | null
  refresh: () => void
}

export const AppStatusContext = createContext<AppStatusValue | null>(null)

/** API health and model metadata, provided app-wide by <AppStatusProvider>. */
export function useAppStatus(): AppStatusValue {
  const ctx = useContext(AppStatusContext)
  if (!ctx) throw new Error('useAppStatus must be used inside AppStatusProvider')
  return ctx
}
