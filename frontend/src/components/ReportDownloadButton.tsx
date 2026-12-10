import { FileDown } from 'lucide-react'
import { useId, useState } from 'react'
import type { ReportModel } from '../lib/report'
import { Button } from './ui'

type State = { kind: 'idle' } | { kind: 'working' } | { kind: 'done'; fileName: string } | { kind: 'error' }

/**
 * "Download PDF Report": builds the report in the browser (no data leaves the device) and saves it.
 * The PDF library is loaded on first click, so the button shows a loading state while that happens.
 */
export function ReportDownloadButton({ getModel }: { getModel: () => ReportModel }) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const statusId = useId()

  const run = async () => {
    setState({ kind: 'working' })
    try {
      const model = getModel()
      const { downloadReport } = await import('../lib/reportPdf')
      await downloadReport(model)
      setState({ kind: 'done', fileName: model.fileName })
    } catch (err) {
      console.error('PDF report failed', err)
      setState({ kind: 'error' })
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button variant="primary" onClick={run} loading={state.kind === 'working'} aria-describedby={statusId}>
        {state.kind !== 'working' && <FileDown className="size-4" aria-hidden />}
        {state.kind === 'working' ? 'Preparing PDF…' : 'Download PDF Report'}
      </Button>
      <p id={statusId} role="status" className="text-xs text-navy-500 empty:hidden">
        {state.kind === 'done' && `PDF created: ${state.fileName}`}
      </p>
      {state.kind === 'error' && (
        <p role="alert" className="max-w-xs text-xs text-red-700">
          The PDF could not be created. Please try again.
        </p>
      )}
    </div>
  )
}
