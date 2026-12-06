import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import type { ParticipantQuery } from '../api/types'
import { participant, participantPage } from '../test/fixtures'
import { DatasetPage } from './DatasetPage'

// 30 records: Excel rows 2–31, ages 10, 12, …, 68.
const ALL = Array.from({ length: 30 }, (_, i) => participant(i + 2, 10 + i * 2))
const queries: ParticipantQuery[] = []
let fail = false

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      // Minimal stand-in for GET /api/participants: filter, then paginate.
      participants: async (q: ParticipantQuery) => {
        queries.push(q)
        if (fail) throw new actual.ApiRequestError('Cannot reach the API.', null, 'network_error')
        const rows = ALL.filter(
          (r) =>
            (q.excel_row === undefined || r.source_excel_row === q.excel_row) &&
            (q.min_age === undefined || r.age >= q.min_age) &&
            (q.max_age === undefined || r.age <= q.max_age),
        )
        const page = q.page ?? 1
        const size = q.page_size ?? 25
        return participantPage(rows.slice((page - 1) * size, page * size), page, size, rows.length)
      },
    },
  }
})

function Location() {
  return <p data-testid="location">{useLocation().pathname + useLocation().search}</p>
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/dataset']}>
      <Routes>
        <Route path="/dataset" element={<DatasetPage />} />
        <Route path="/audiogram" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const excelRows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(2) // two header rows
    .map((r) => within(r).queryAllByRole('cell')[0]?.textContent)

describe('DatasetPage', () => {
  beforeEach(() => {
    queries.length = 0
    fail = false
  })

  it('lists the first page of records with a summary', async () => {
    renderPage()
    expect(await screen.findByText(/30 records · page 1 of 2/)).toBeInTheDocument()
    expect(excelRows()).toHaveLength(25)
    expect(excelRows()[0]).toBe('2')
  })

  it('paginates forwards and backwards', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /next/i }))
    expect(await screen.findByText(/page 2 of 2/)).toBeInTheDocument()
    expect(excelRows()).toEqual(['27', '28', '29', '30', '31'])
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /previous/i }))
    expect(await screen.findByText(/page 1 of 2/)).toBeInTheDocument()
  })

  it('changes the page size and returns to page 1', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.click(screen.getByRole('button', { name: /next/i }))
    await screen.findByText(/page 2 of 2/)
    await user.selectOptions(screen.getByLabelText('Rows per page'), '10')
    expect(await screen.findByText(/page 1 of 3/)).toBeInTheDocument()
    expect(queries.at(-1)).toMatchObject({ page: 1, page_size: 10 })
  })

  it('searches by Excel row', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.type(screen.getByLabelText('Excel row'), '15')
    await user.click(screen.getByRole('button', { name: /apply/i }))
    expect(await screen.findByText(/^1 record · page 1 of 1/)).toBeInTheDocument()
    expect(excelRows()).toEqual(['15'])
    expect(queries.at(-1)).toMatchObject({ excel_row: 15, page: 1 })
  })

  it('filters by an age range and resets back to all records', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.type(screen.getByLabelText('Min age'), '20')
    await user.type(screen.getByLabelText('Max age'), '30')
    await user.click(screen.getByRole('button', { name: /apply/i }))
    // Ages 20, 22, …, 30 → rows 7–12.
    expect(await screen.findByText(/^6 records · page 1 of 1/)).toBeInTheDocument()
    expect(excelRows()).toEqual(['7', '8', '9', '10', '11', '12'])
    expect(queries.at(-1)).toMatchObject({ min_age: 20, max_age: 30 })

    await user.click(screen.getByRole('button', { name: /reset/i }))
    expect(await screen.findByText(/30 records · page 1 of 2/)).toBeInTheDocument()
    expect(screen.getByLabelText('Min age')).toHaveValue('')
  })

  it('applying a filter from page 2 starts again at page 1', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.click(screen.getByRole('button', { name: /next/i }))
    await screen.findByText(/page 2 of 2/)
    await user.type(screen.getByLabelText('Min age'), '10')
    await user.click(screen.getByRole('button', { name: /apply/i }))
    expect(await screen.findByText(/30 records · page 1 of 2/)).toBeInTheDocument()
  })

  it.each([
    [{ min: '50', max: '20' }, /minimum age must not be greater than maximum age/i],
    [{ min: 'abc', max: '' }, /minimum age must be a number from 0 to 120/i],
    [{ min: '', max: '200' }, /maximum age must be a number from 0 to 120/i],
  ])('rejects invalid ages %o without calling the API', async ({ min, max }, message) => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    const before = queries.length
    if (min) await user.type(screen.getByLabelText('Min age'), min)
    if (max) await user.type(screen.getByLabelText('Max age'), max)
    await user.click(screen.getByRole('button', { name: /apply/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(queries.length).toBe(before)
  })

  it('rejects a non-integer Excel row', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.type(screen.getByLabelText('Excel row'), '1.5')
    await user.click(screen.getByRole('button', { name: /apply/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/whole number/i)
  })

  it('shows an empty-results message when nothing matches', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    await user.type(screen.getByLabelText('Min age'), '100')
    await user.click(screen.getByRole('button', { name: /apply/i }))
    expect(await screen.findByText(/no records match these filters/i)).toBeInTheDocument()
    expect(screen.getByText(/^0 records/)).toBeInTheDocument()
  })

  it('opens the audiogram for a row with the keyboard', async () => {
    const user = renderPage()
    await screen.findByText(/page 1 of 2/)
    const row = screen.getByRole('cell', { name: '5' }).closest('tr')!
    row.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('location')).toHaveTextContent('/audiogram?row=5')
  })

  it('has no axe violations', async () => {
    renderPage()
    await screen.findByText(/page 1 of 2/)
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('shows an error with a retry when the API is unreachable', async () => {
    fail = true
    const user = renderPage()
    expect(await screen.findByText(/could not load records/i)).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: /try again|retry/i }))
    expect(await screen.findByText(/30 records · page 1 of 2/)).toBeInTheDocument()
  })
})
