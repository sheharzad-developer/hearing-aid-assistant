import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../test/axe'
import { ApiRequestError } from '../api/client'
import type { ReportModel } from '../lib/report'
import { audiogram, participant, participantPage, PREDICTION } from '../test/fixtures'
import { AudiogramPage } from './AudiogramPage'

const requested: number[] = []
const AGES: Record<number, number> = { 2: 5, 3: 30, 4: 50 }

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      participants: async () => participantPage(Object.entries(AGES).map(([r, a]) => participant(Number(r), a))),
      audiogram: async (row: number) => {
        requested.push(row)
        if (!(row in AGES))
          throw new actual.ApiRequestError(`No record with Source_Excel_Row ${row}.`, 404, 'participant_not_found')
        return audiogram(row, AGES[row])
      },
      predict: vi.fn(),
    },
  }
})

const downloadReport = vi.hoisted(() => vi.fn<(model: ReportModel) => Promise<void>>(async () => {}))
vi.mock('../lib/reportPdf', () => ({ downloadReport }))

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  const { FixedSizeContainer } = await import('../test/recharts')
  return { ...actual, ResponsiveContainer: FixedSizeContainer }
})

function renderPage(path = '/audiogram') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AudiogramPage />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

/** Frequencies drawn on the chart for one series. */
function drawn(series: string) {
  const chart = screen.getByRole('img', { name: /audiogram for excel row/i })
  return [...chart.querySelectorAll(`[data-series="${series}"]`)].map((el) => Number(el.getAttribute('data-hz')))
}

async function sourceRow() {
  const label = await screen.findByText('Excel source row')
  return label.nextElementSibling?.textContent
}

describe('AudiogramPage', () => {
  beforeEach(() => {
    requested.length = 0
    downloadReport.mockClear()
  })

  it('selects the first adult record by default and shows its measurements', async () => {
    renderPage()
    expect(await sourceRow()).toBe('3')
    expect(requested).toContain(3)
    expect(screen.getByText('Measured data')).toBeInTheDocument()
    expect(screen.getByText(/record 2 of 3/i)).toBeInTheDocument()
  })

  it('moves between participants with the previous and next buttons', async () => {
    const user = renderPage()
    await sourceRow()
    await user.click(screen.getByRole('button', { name: 'Next record' }))
    expect(await screen.findByText(/record 3 of 3/i)).toBeInTheDocument()
    expect(await sourceRow()).toBe('4')
    expect(screen.getByRole('button', { name: 'Next record' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Previous record' }))
    await user.click(await screen.findByRole('button', { name: 'Previous record' }))
    expect(await screen.findByText(/record 1 of 3/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous record' })).toBeDisabled()
  })

  it('opens the record typed into the Excel row search', async () => {
    const user = renderPage()
    await sourceRow()
    const input = screen.getByLabelText('Excel row')
    await user.clear(input)
    await user.type(input, '4{Enter}')
    expect(await screen.findByText(/record 3 of 3/i)).toBeInTheDocument()
    expect(requested.at(-1)).toBe(4)
  })

  it('rejects a non-numeric row and reports an unknown row from the API', async () => {
    const user = renderPage()
    await sourceRow()
    const input = screen.getByLabelText('Excel row')
    await user.clear(input)
    await user.type(input, 'abc{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(/whole row number/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')

    await user.clear(screen.getByLabelText('Excel row'))
    await user.type(screen.getByLabelText('Excel row'), '999{Enter}')
    expect(await screen.findByText(/could not load this record/i)).toBeInTheDocument()
    expect(screen.getByText(/no record with source_excel_row 999/i)).toBeInTheDocument()
  })

  it('opens the row given in the URL', async () => {
    renderPage('/audiogram?row=2')
    expect(await sourceRow()).toBe('2')
  })

  it('shows both ears, then one ear at a time', async () => {
    const user = renderPage()
    await sourceRow()
    const ears = screen.getByRole('group', { name: 'Ears shown' })
    expect(within(ears).getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true')
    expect(drawn('rightAC').length).toBeGreaterThan(0)
    expect(drawn('leftAC').length).toBeGreaterThan(0)

    await user.click(within(ears).getByRole('button', { name: 'right' }))
    expect(within(ears).getByRole('button', { name: 'right' })).toHaveAttribute('aria-pressed', 'true')
    expect(drawn('leftAC')).toEqual([])
    expect(drawn('leftBC')).toEqual([])
    expect(drawn('rightAC').length).toBeGreaterThan(0)

    await user.click(within(ears).getByRole('button', { name: 'left' }))
    expect(drawn('rightAC')).toEqual([])
    expect(drawn('rightBC')).toEqual([])
    expect(drawn('leftAC').length).toBeGreaterThan(0)
  })

  it('toggles bone conduction and air conduction series independently', async () => {
    const user = renderPage()
    await sourceRow()
    const bc = screen.getByRole('checkbox', { name: 'Bone conduction' })
    expect(bc).toBeChecked()
    await user.click(bc)
    expect(drawn('rightBC')).toEqual([])
    expect(drawn('leftBC')).toEqual([])
    expect(drawn('rightAC').length).toBeGreaterThan(0)
    await user.click(bc)
    expect(drawn('rightBC').length).toBeGreaterThan(0)

    // Air conduction via the interactive legend.
    await user.click(screen.getByRole('button', { name: /right ear · air conduction/i }))
    expect(drawn('rightAC')).toEqual([])
    expect(drawn('rightBC').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /show all/i }))
    expect(drawn('rightAC').length).toBeGreaterThan(0)
  })

  it('never plots or tabulates bone conduction at 250 Hz or 8000 Hz', async () => {
    renderPage()
    await sourceRow()
    for (const hz of [...drawn('rightBC'), ...drawn('leftBC')]) expect([250, 8000]).not.toContain(hz)
    for (const ear of ['Right ear', 'Left ear']) {
      const table = screen.getByRole('table', { name: new RegExp(`${ear}: measured thresholds`) })
      for (const hz of ['250 Hz', '8 kHz']) {
        const row = within(table).getByRole('rowheader', { name: hz }).closest('tr')!
        const [, bcCell] = within(row).getAllByRole('cell')
        expect(bcCell).toHaveTextContent(/not measured/i)
      }
    }
  })

  it('keeps a missing measurement missing in both the chart and the table', async () => {
    renderPage()
    await sourceRow()
    // The fixture has no right-ear AC value at 4000 Hz.
    expect(drawn('rightAC')).not.toContain(4000)
    const table = screen.getByRole('table', { name: /right ear: measured thresholds/i })
    const row = within(table).getByRole('rowheader', { name: '4 kHz' }).closest('tr')!
    const [acCell, bcCell] = within(row).getAllByRole('cell')
    expect(acCell).toHaveTextContent(/not measured/i)
    expect(bcCell).toHaveTextContent('35')
  })

  it('states that bone-conduction masking is not documented', async () => {
    renderPage()
    await sourceRow()
    expect(screen.getByText(/does not record whether masking was used/i)).toBeInTheDocument()
    expect(screen.queryByText(/\bmasked bone conduction\b/i)).toBeNull()
  })

  it('has no axe violations', async () => {
    renderPage()
    await sourceRow()
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('offers a collapsed "How to read this audiogram" guide that expands in place', async () => {
    const user = renderPage()
    await sourceRow()
    const toggle = screen.getByRole('button', { name: 'How to read this audiogram' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const guide = screen.getByRole('region', { name: 'How to read this audiogram' })
    expect(guide).toHaveTextContent('no bone-conduction measurements at 250 and 8000 Hz')
    expect(guide).toHaveTextContent('500, 1000 and 2000 Hz')
    // the chart and its controls are unaffected
    expect(screen.getByRole('img', { name: /audiogram for excel row 3/i })).toBeInTheDocument()
    expect(await axeViolations(document.body)).toEqual([])
  })

  it('downloads a PDF report of the record shown, without a model estimate by default', async () => {
    const user = renderPage()
    await sourceRow()
    await user.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    expect(await screen.findByText(/PDF created: hearing-assistant-audiogram-row-3-/)).toBeInTheDocument()
    const model = downloadReport.mock.calls[0][0]
    expect(model.record[0]).toEqual({ label: 'Excel source row', value: '3' })
    expect(model.ears[0].thresholds[4].air).toBe('Not measured')
    expect(model.prediction).toBeNull()
  })

  it('includes the model estimate in the report only for the record it was made for', async () => {
    const { api } = await import('../api/client')
    vi.mocked(api.predict).mockResolvedValue(PREDICTION)
    const user = renderPage()
    await sourceRow()
    await user.click(screen.getByRole('button', { name: 'Estimate this record' }))
    await screen.findByText(/percentage points/)
    await user.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    await screen.findByText(/PDF created/)
    const withEstimate = downloadReport.mock.calls[0][0]
    expect(withEstimate.prediction?.estimate).toBe('97.6%')
    expect(withEstimate.prediction?.measured).toBe('92%')

    await user.click(screen.getByRole('button', { name: 'Next record' }))
    expect(await sourceRow()).toBe('4')
    await user.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    await screen.findByText(/PDF created: hearing-assistant-audiogram-row-4-/)
    const otherRecord = downloadReport.mock.calls[1][0]
    expect(otherRecord.record[0].value).toBe('4')
    expect(otherRecord.prediction).toBeNull()
  })

  it('shows an error when the record list cannot be loaded', async () => {
    const { api } = await import('../api/client')
    const spy = vi.spyOn(api, 'participants').mockRejectedValueOnce(new ApiRequestError('down', null, 'network_error'))
    renderPage()
    expect(await screen.findByText(/could not load the record list/i)).toBeInTheDocument()
    spy.mockRestore()
  })
})
