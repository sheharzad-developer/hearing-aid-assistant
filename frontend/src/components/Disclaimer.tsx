import { Info } from 'lucide-react'
import { disclaimerText } from '../lib/disclaimer'

/** Compact, low-emphasis version of the required educational warning, shown at the top of every page. */
export function Disclaimer({ rmse }: { rmse?: number | null }) {
  return (
    <div
      role="note"
      aria-label="Educational disclaimer"
      className="flex items-start gap-2 border-b border-line pb-3 text-[12px] leading-snug text-navy-500"
    >
      <Info className="mt-px size-3.5 shrink-0 text-amber-600" aria-hidden />
      <p>{disclaimerText(rmse)}</p>
    </div>
  )
}
