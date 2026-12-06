import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../api/client'
import { METADATA, OVERVIEW } from '../test/fixtures'
import { AboutPage } from './AboutPage'

let overviewImpl: () => Promise<unknown> = async () => OVERVIEW

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, api: { ...actual.api, overview: () => overviewImpl() } }
})

vi.mock('../context/AppStatus', () => ({
  useAppStatus: () => ({ connection: 'connected', health: null, metadata: METADATA, refresh: () => {} }),
}))

function renderPage() {
  render(
    <MemoryRouter>
      <AboutPage />
    </MemoryRouter>,
  )
}

describe('AboutPage', () => {
  beforeEach(() => {
    overviewImpl = async () => OVERVIEW
  })

  it('links to the hearing-aids background page', () => {
    renderPage()
    expect(screen.getByRole('link', { name: /background: hearing aids/i })).toHaveAttribute('href', '/hearing-aids')
  })

  it('reads record counts from the overview API instead of hardcoding them', async () => {
    renderPage()
    expect(await screen.findByText(/413 rows per ear; 2 exact duplicates removed/)).toBeInTheDocument()
    expect(screen.getByText('411')).toBeInTheDocument()
    expect(screen.queryByText(/323|324/)).toBeNull()
  })

  it('says the counts are unavailable when the API fails', async () => {
    overviewImpl = async () => {
      throw new ApiRequestError('down', null, 'network_error')
    }
    renderPage()
    expect(await screen.findByText(/record counts are unavailable/i)).toBeInTheDocument()
  })
})
