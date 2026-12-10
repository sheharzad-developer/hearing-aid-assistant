import { describe, expect, it, vi } from 'vitest'
import { audiogram } from '../test/fixtures'
import { buildReportModel } from './report'
import { downloadReport } from './reportPdf'

const saved = vi.hoisted(() => [] as { fileName: string; pages: number; bytes: number }[])

// Real jsPDF, with save() captured instead of triggering a browser download.
vi.mock('jspdf', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jspdf')>()
  class CapturingPDF extends actual.jsPDF {
    save = ((fileName: string) => {
      saved.push({ fileName, pages: this.getNumberOfPages(), bytes: this.output('arraybuffer').byteLength })
      return this
    }) as unknown as InstanceType<typeof actual.jsPDF>['save']
  }
  return { ...actual, jsPDF: CapturingPDF, default: CapturingPDF }
})

describe('downloadReport', () => {
  it('builds the PDF locally and saves it under the report file name, without network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const model = buildReportModel({ data: audiogram(7), now: new Date(2026, 11, 8, 12, 0) })
    await downloadReport(model)
    expect(saved).toHaveLength(1)
    expect(saved[0].fileName).toBe('hearing-assistant-audiogram-row-7-2026-12-08.pdf')
    expect(saved[0].pages).toBeGreaterThanOrEqual(2)
    expect(saved[0].bytes).toBeGreaterThan(10_000)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})
