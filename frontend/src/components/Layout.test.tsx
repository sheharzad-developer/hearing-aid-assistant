import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import type { ModelMetadata } from '../api/types'
import { NAV_ITEMS } from '../lib/navigation'
import { HEALTH_OK, METADATA } from '../test/fixtures'
import { Layout } from './Layout'

let metadata: ModelMetadata | null = METADATA

vi.mock('../context/AppStatus', () => ({
  useAppStatus: () => ({ connection: 'connected', health: HEALTH_OK, metadata, refresh: () => {} }),
}))

function renderAt(path: string) {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          {NAV_ITEMS.map((item) => (
            <Route key={item.to} path={item.to} element={<h1>{item.label} content</h1>} />
          ))}
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

/** The always-present desktop sidebar (the drawer is a second copy that only exists while open). */
const sidebar = () => within(screen.getAllByRole('navigation', { name: 'Main' })[0])

describe('Layout', () => {
  it('lists every page in the main navigation in order', () => {
    renderAt('/')
    const links = sidebar().getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(NAV_ITEMS.map((i) => i.label))
    expect(links.map((l) => l.getAttribute('href'))).toEqual(NAV_ITEMS.map((i) => i.to))
  })

  it('marks only the current page as active', async () => {
    const user = renderAt('/dataset')
    expect(sidebar().getByRole('link', { name: 'Dataset Explorer' })).toHaveAttribute('aria-current', 'page')
    // Overview uses an exact match, so it must not light up on other pages.
    expect(sidebar().getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')

    await user.click(sidebar().getByRole('link', { name: 'Model Insights' }))
    expect(screen.getByRole('heading', { name: 'Model Insights content' })).toBeInTheDocument()
    expect(sidebar().getByRole('link', { name: 'Model Insights' })).toHaveAttribute('aria-current', 'page')
    expect(sidebar().getByRole('link', { name: 'Dataset Explorer' })).not.toHaveAttribute('aria-current')
    expect(document.title).toBe('Model Insights · Hearing Assistant')
  })

  it('opens the mobile menu, navigates, and closes it', async () => {
    const user = renderAt('/')
    expect(screen.queryByRole('dialog')).toBeNull()
    const open = screen.getByRole('button', { name: 'Open menu' })
    await user.click(open)
    const drawer = screen.getByRole('dialog', { name: 'Navigation' })
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    await user.click(within(drawer).getByRole('link', { name: 'Audiogram' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Audiogram content' })).toBeInTheDocument()
  })

  it('closes the mobile menu with Escape and with the close button, returning focus to the trigger', async () => {
    const user = renderAt('/')
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close menu' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('moves focus into the menu when it opens and keeps Tab inside it', async () => {
    const user = renderAt('/')
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Close menu' })).toHaveFocus()
    // Tab through every control (close button + 7 links) and wrap around.
    for (let i = 0; i < NAV_ITEMS.length + 3; i++) {
      await user.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }
    await user.tab({ shift: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('provides a skip link to the main content', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
  })

  it.each(NAV_ITEMS.map((item) => item.to))('shows the full disclaimer on %s, above the page content', (path) => {
    renderAt(path)
    const note = screen.getByRole('note', { name: 'Educational disclaimer' })
    expect(note).toHaveTextContent(
      'Educational prototype only. Predictions are estimates from a limited research dataset and must not be used for diagnosis, screening, treatment, or hearing-aid settings.',
    )
    expect(note.compareDocumentPosition(screen.getByRole('heading', { level: 1 }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('uses the cross-validation RMSE from the model metadata in the disclaimer', () => {
    metadata = { ...METADATA, primary_performance: { ...METADATA.primary_performance, RMSE_mean: 11.27 } }
    renderAt('/')
    expect(screen.getByRole('note', { name: 'Educational disclaimer' })).toHaveTextContent(
      /approximately 11\.27 percentage points/,
    )
    metadata = METADATA
  })

  it('keeps the shorter educational note in the sidebar', () => {
    renderAt('/')
    expect(screen.getAllByText('Not for diagnosis, screening or hearing-aid fitting.').length).toBeGreaterThan(0)
  })

  it('has no axe violations, with the mobile menu closed and open', async () => {
    const user = renderAt('/')
    expect(await axeViolations(document.body)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([])
  })

  it('shows the API connection status', () => {
    renderAt('/')
    expect(screen.getAllByRole('status').some((s) => /api connected/i.test(s.textContent ?? ''))).toBe(true)
  })
})
