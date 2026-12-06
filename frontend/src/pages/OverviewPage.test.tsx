import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import type { OverviewResponse } from '../api/types'
import { HEALTH_OK, METADATA, OVERVIEW, audiogram, participant, participantPage } from '../test/fixtures'
import { OverviewPage } from './OverviewPage'

let overviewImpl: () => Promise<OverviewResponse> = async () => OVERVIEW
let overviewCalls = 0

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      overview: () => {
        overviewCalls++
        return overviewImpl()
      },
      participants: async () => participantPage([participant(3, 30), participant(4, 50)]),
      audiogram: async (row: number) => audiogram(row),
    },
  }
})

vi.mock('../context/AppStatus', () => ({
  useAppStatus: () => ({ connection: 'connected', health: HEALTH_OK, metadata: METADATA, refresh: () => {} }),
}))

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  const { FixedSizeContainer } = await import('../test/recharts')
  return { ...actual, ResponsiveContainer: FixedSizeContainer }
})

function renderPage() {
  render(
    <MemoryRouter>
      <OverviewPage />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const metrics = () => within(screen.getByRole('region', { name: 'Key metrics' }))

describe('OverviewPage', () => {
  beforeEach(() => {
    overviewImpl = async () => OVERVIEW
    overviewCalls = 0
  })

  it('shows the headline metrics returned by /api/overview', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Key metrics' })
    expect(metrics().getByText('411')).toBeInTheDocument()
    expect(metrics().getByText(/413 in the source file · 2 exact duplicates removed/)).toBeInTheDocument()
    expect(metrics().getByText('Test Regressor')).toBeInTheDocument()
    expect(metrics().getByText('6.12')).toBeInTheDocument()
    expect(metrics().getByText('10.81')).toBeInTheDocument()
    expect(metrics().getByText(/± 0.77 across 15 folds/)).toBeInTheDocument()
    expect(overviewCalls).toBe(1)
  })

  it('does not show any value that the API did not provide', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Key metrics' })
    // The real artifacts say 323 records / CV MAE 5.46; the mocked API says otherwise, so neither may appear.
    expect(metrics().queryByText(/\b323\b/)).toBeNull()
    expect(metrics().queryByText('5.46')).toBeNull()
  })

  it('shows placeholders, not invented numbers, when model metrics are unavailable', async () => {
    overviewImpl = async () => ({ ...OVERVIEW, model_type: null, runner_up_model: null, cv_metrics: null })
    renderPage()
    await screen.findByRole('region', { name: 'Key metrics' })
    expect(metrics().getByText('Unavailable')).toBeInTheDocument()
    expect(metrics().getAllByText('—')).toHaveLength(2)
    expect(metrics().getByText(/model metadata unavailable/i)).toBeInTheDocument()
  })

  it('shows a loading state while the overview request is pending', async () => {
    overviewImpl = () => new Promise(() => {})
    renderPage()
    expect(screen.getByText(/loading overview/i)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Key metrics' })).toBeNull()
  })

  it('shows an error with a working retry when the request fails', async () => {
    const { ApiRequestError } = await import('../api/client')
    overviewImpl = async () => {
      throw new ApiRequestError('Cannot reach the Hearing Assistant API.', null, 'network_error')
    }
    const user = renderPage()
    expect(await screen.findByText(/could not load the overview/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot reach the hearing assistant api/i)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Key metrics' })).toBeNull()

    overviewImpl = async () => OVERVIEW
    await user.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByRole('region', { name: 'Key metrics' })).toBeInTheDocument()
    expect(overviewCalls).toBe(2)
  })

  it('has no axe violations', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Key metrics' })
    await screen.findByText(/open in audiogram explorer/i)
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('reports each backend health check', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Key metrics' })
    for (const check of ['Model loaded', 'Metadata loaded', 'Dataset loaded', 'Dataset matches training data']) {
      expect(screen.getByText(check)).toBeInTheDocument()
    }
  })
})
