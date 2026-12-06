import { ShieldAlert } from 'lucide-react'
import { disclaimerText } from '../lib/disclaimer'

export function Disclaimer({ rmse }: { rmse?: number | null }) {
  return (
    <div
      role="note"
      aria-label="Educational disclaimer"
      className="flex items-start gap-2.5 rounded-lg border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-amber-950"
    >
      <ShieldAlert className="mt-px size-4 shrink-0 text-amber-700" aria-hidden />
      <p>{disclaimerText(rmse)}</p>
    </div>
  )
}
