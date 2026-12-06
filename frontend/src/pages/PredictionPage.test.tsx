import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import { ApiRequestError } from '../api/client'
import { EXAMPLE, METADATA, PREDICTION } from '../test/fixtures'
import { PredictionPage } from './PredictionPage'

// Plain functions (not vi.fn spies) so rejected promises are only observed by the page.
const calls: unknown[] = []
let predictImpl: (body: unknown) => Promise<unknown> = async () => PREDICTION

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  const predict = (body: unknown) => {
    calls.push(body)
    return predictImpl(body)
  }
  return { ...actual, api: { ...actual.api, predict, audiogram: vi.fn() } }
})

vi.mock('../context/AppStatus', () => ({
  useAppStatus: () => ({ connection: 'connected', health: null, metadata: METADATA, refresh: () => {} }),
}))

function renderPage() {
  render(
    <MemoryRouter>
      <PredictionPage />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

describe('PredictionPage', () => {
  beforeEach(() => {
    calls.length = 0
    predictImpl = async () => PREDICTION
  })

  it('sends the inputs and shows the estimate with CV metrics', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(calls).toEqual([EXAMPLE])
    expect(await screen.findByText('97.6')).toBeInTheDocument()
    expect(screen.getByText('9.34')).toBeInTheDocument() // CV RMSE
    expect(screen.getByText(/guaranteed range for this estimate/i)).toBeInTheDocument()
  })

  it('has no axe violations before and after an estimate', async () => {
    const user = renderPage()
    expect(await axeViolations(document.body)).toEqual([])
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    await screen.findByText('97.6')
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('shows outside-training-range warnings returned by the API', async () => {
    predictImpl = async () => ({
      ...PREDICTION,
      outside_training_range: true,
      outside_training_range_columns: ['AC_8000_Right'],
      warnings: ["Values outside the training range in ['AC_8000_Right']; predictions there are extrapolations."],
    })
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(await screen.findByText('Outside the training range')).toBeInTheDocument()
    expect(screen.getByText(/Air conduction · 8 kHz is outside/)).toBeInTheDocument()
  })

  it('shows API validation errors', async () => {
    // Create the rejection lazily so it is never an unhandled promise.
    predictImpl = () =>
      Promise.reject(
        new ApiRequestError('Impossible input values:', 422, 'invalid_input', [
          { field: null, message: 'Age must be between 0 and 120 years (rows [0]).' },
        ]),
      )
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(await screen.findByText('Prediction not possible')).toBeInTheDocument()
    expect(screen.getByText(/Age must be between 0 and 120/)).toBeInTheDocument()
  })

  it('flags the estimate as out of date when inputs change, and clears the flag on re-run', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(await screen.findByText('97.6')).toBeInTheDocument()
    expect(screen.queryByText(/inputs have changed/i)).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText('Age'))
    await user.type(screen.getByLabelText('Age'), '50')
    expect(screen.getByText(/inputs have changed since this estimate/i)).toBeInTheDocument()
    expect(screen.getByText('97.6')).toBeInTheDocument() // old value stays visible, but flagged

    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(await screen.findByText('97.6')).toBeInTheDocument()
    expect(screen.queryByText(/inputs have changed/i)).not.toBeInTheDocument()
  })

  it('does not call the API when the form is invalid', async () => {
    const user = renderPage()
    await user.click(screen.getByRole('button', { name: /estimate speech discrimination/i }))
    expect(calls).toEqual([])
  })
})
