import axios, { AxiosError } from 'axios'
import type {
  ApiErrorDetail,
  AudiogramResponse,
  HealthResponse,
  ModelMetadata,
  OverviewResponse,
  ParticipantPage,
  ParticipantQuery,
  PredictionRequest,
  PredictionResponse,
} from './types'

// Empty base URL = same origin; Vite's dev server proxies /api to FastAPI.
export const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '',
  timeout: 15000,
})

export class ApiRequestError extends Error {
  status: number | null
  code: string
  details: ApiErrorDetail[]

  constructor(message: string, status: number | null, code: string, details: ApiErrorDetail[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

/** Convert any request failure into a readable ApiRequestError. */
export function toApiError(err: unknown): ApiRequestError {
  if (err instanceof ApiRequestError) return err
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<{ error?: { code: string; message: string; details?: ApiErrorDetail[] } }>
    const body = axiosErr.response?.data?.error
    if (body) {
      return new ApiRequestError(body.message, axiosErr.response?.status ?? null, body.code, body.details ?? [])
    }
    if (!axiosErr.response && (axiosErr.code === 'ECONNABORTED' || axiosErr.code === 'ETIMEDOUT')) {
      return new ApiRequestError(
        'The Hearing Assistant API took too long to respond. Please try again.',
        null,
        'timeout',
      )
    }
    if (!axiosErr.response) {
      return new ApiRequestError(
        'Cannot reach the Hearing Assistant API. Make sure the backend is running on port 8000.',
        null,
        'network_error',
      )
    }
    return new ApiRequestError(
      `Request failed (HTTP ${axiosErr.response.status}).`,
      axiosErr.response.status,
      'http_error',
    )
  }
  return new ApiRequestError('Unexpected error.', null, 'unknown')
}

async function get<T>(url: string, params?: object): Promise<T> {
  try {
    return (await http.get<T>(url, { params })).data
  } catch (err) {
    throw toApiError(err)
  }
}

export const api = {
  health: () => get<HealthResponse>('/api/health'),
  overview: () => get<OverviewResponse>('/api/overview'),
  metadata: () => get<ModelMetadata>('/api/model/metadata'),
  participants: (query: ParticipantQuery) => get<ParticipantPage>('/api/participants', query),
  audiogram: (row: number) => get<AudiogramResponse>(`/api/participants/${row}/audiogram`),
  predict: async (body: PredictionRequest): Promise<PredictionResponse> => {
    try {
      return (await http.post<PredictionResponse>('/api/predict', body)).data
    } catch (err) {
      throw toApiError(err)
    }
  },
}
