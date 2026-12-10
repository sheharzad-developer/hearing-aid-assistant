import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildReportModel, type ReportModel } from '../lib/report'
import { audiogram } from '../test/fixtures'
import { axeViolations } from '../test/axe'
import { ReportDownloadButton } from './ReportDownloadButton'

const downloadReport = vi.hoisted(() => vi.fn<(model: ReportModel) => Promise<void>>())
vi.mock('../lib/reportPdf', () => ({ downloadReport }))

const model = () => buildReportModel({ data: audiogram(7), now: new Date(2026, 11, 8, 12, 0) })

afterEach(() => {
  downloadReport.mockReset()
  vi.restoreAllMocks()
})

describe('ReportDownloadButton', () => {
  it('generates the report from the current data on click and confirms it', async () => {
    downloadReport.mockResolvedValue()
    const getModel = vi.fn(model)
    render(<ReportDownloadButton getModel={getModel} />)
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    expect(getModel).toHaveBeenCalledOnce()
    expect(downloadReport).toHaveBeenCalledWith(expect.objectContaining({ fileName: model().fileName }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'PDF created: hearing-assistant-audiogram-row-7-2026-12-08.pdf',
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a loading state and blocks repeat clicks while the PDF is being prepared', async () => {
    let finish!: () => void
    downloadReport.mockReturnValue(new Promise<void>((r) => (finish = r)))
    render(<ReportDownloadButton getModel={model} />)
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    const busy = await screen.findByRole('button', { name: 'Preparing PDF…' })
    expect(busy).toBeDisabled()
    await userEvent.click(busy)
    expect(downloadReport).toHaveBeenCalledTimes(1)
    finish()
    expect(await screen.findByRole('button', { name: 'Download PDF Report' })).toBeEnabled()
  })

  it('reports a failure and lets the user try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    downloadReport.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce()
    render(<ReportDownloadButton getModel={model} />)
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The PDF could not be created. Please try again.')
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    expect(await screen.findByRole('status')).toHaveTextContent('PDF created')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reports a failure while building the report content', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ReportDownloadButton
        getModel={() => {
          throw new Error('bad data')
        }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(downloadReport).not.toHaveBeenCalled()
  })

  it('works from the keyboard', async () => {
    downloadReport.mockResolvedValue()
    render(<ReportDownloadButton getModel={model} />)
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Download PDF Report' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(downloadReport).toHaveBeenCalledOnce()
  })

  it('has no axe violations', async () => {
    downloadReport.mockResolvedValue()
    const { container } = render(<ReportDownloadButton getModel={model} />)
    expect(await axeViolations(container)).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF Report' }))
    await screen.findByText(/PDF created/)
    expect(await axeViolations(container)).toEqual([])
  })
})
