import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import type { ModelMetadata } from '../api/types'
import { featureLabel } from '../lib/features'
import { METADATA } from '../test/fixtures'
import { ModelInsightsPage } from './ModelInsightsPage'

let metadata: ModelMetadata | null = METADATA

vi.mock('../context/AppStatus', () => ({
  useAppStatus: () => ({ connection: 'connected', health: null, metadata, refresh: () => {} }),
}))

function renderPage() {
  render(
    <MemoryRouter>
      <ModelInsightsPage />
    </MemoryRouter>,
  )
}

describe('ModelInsightsPage', () => {
  it('lists every compared model from the metadata, including the baseline', () => {
    metadata = METADATA
    renderPage()
    const table = screen.getByRole('table', { name: /cross-validation metrics by model/i })
    for (const row of METADATA.model_comparison) {
      expect(within(table).getByText(row.model)).toBeInTheDocument()
    }
    expect(within(table).getByText('13.08')).toBeInTheDocument() // baseline CV RMSE
    expect(screen.getByText(/lowest mean cv rmse among non-baseline models/i)).toBeInTheDocument()
  })

  it('labels feature importance as coming from the Random Forest, not the selected model', () => {
    metadata = METADATA
    renderPage()
    expect(screen.getByText(/not the selected model/i, { selector: 'span' })).toBeInTheDocument()
    expect(screen.getAllByText(featureLabel('BC_2000_Right')).length).toBeGreaterThan(0)
  })

  it('has no axe violations', async () => {
    metadata = METADATA
    renderPage()
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('says so when metadata is unavailable instead of showing numbers', () => {
    metadata = null
    renderPage()
    expect(screen.getByText(/model metadata is unavailable/i)).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
})
