import { AlertCircle, Loader2, RotateCw } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { ApiRequestError } from '../api/client'
import { cx } from '../lib/cx'

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-[10px] border border-line bg-white shadow-card', className)}>{children}</section>
  )
}

export function CardHeader({
  title,
  description,
  icon,
  action,
}: {
  title: string
  description?: ReactNode
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-canvas text-navy-700 ring-1 ring-line ring-inset [&>svg]:size-[15px]">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] leading-7 font-semibold tracking-[-0.01em] text-navy-950">{title}</h2>
          {description && <p className="text-[13px] leading-snug text-navy-500">{description}</p>}
        </div>
      </div>
      {action}
    </header>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'default' | 'accent' | 'teal'
}) {
  const iconTone = {
    default: 'bg-canvas text-navy-700',
    accent: 'bg-accent-soft text-accent-ink',
    teal: 'bg-teal-soft text-teal-ink',
  }[tone]
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-navy-500">{label}</p>
        {icon && <span className={cx('rounded-md p-1.5 [&>svg]:size-4', iconTone)}>{icon}</span>}
      </div>
      <p className="mt-3 text-[28px] leading-none font-semibold tracking-[-0.02em] text-navy-950 tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-2.5 text-[13px] leading-snug text-navy-500">{hint}</p>}
    </Card>
  )
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'teal' | 'amber' | 'red'
}) {
  const tones = {
    neutral: 'bg-canvas text-navy-700 ring-line',
    accent: 'bg-accent-soft text-accent-ink ring-blue-200',
    teal: 'bg-teal-soft text-teal-ink ring-teal-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    red: 'bg-red-50 text-red-700 ring-red-200',
  }
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        tones[tone],
      )}
    >
      {children}
    </span>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost'
  loading?: boolean
}

export function Button({ variant = 'secondary', loading, className, children, disabled, ...rest }: ButtonProps) {
  const styles = {
    primary: 'bg-brand text-white shadow-sm hover:bg-navy-800 disabled:bg-navy-400',
    secondary: 'border border-line-strong bg-white text-navy-800 hover:bg-canvas disabled:text-navy-400',
    ghost: 'text-navy-700 hover:bg-canvas disabled:text-navy-400',
  }[variant]
  return (
    <button
      className={cx(
        'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed',
        styles,
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

export function LoadingBlock({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cx('flex items-center justify-center gap-2 py-12 text-sm text-navy-500', className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
  title = 'Something went wrong',
}: {
  error: ApiRequestError
  onRetry?: () => void
  title?: string
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-lg border border-red-200 bg-red-50/60 p-4 text-sm"
    >
      <div className="flex items-start gap-2 text-red-800">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">{title}</p>
          <p className="mt-0.5 text-red-700">{error.message}</p>
          {error.details.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-red-700">
              {error.details.map((d, i) => (
                <li key={i}>
                  {d.field ? <span className="font-medium">{d.field}: </span> : null}
                  {d.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RotateCw className="size-4" aria-hidden /> Try again
        </Button>
      )}
    </div>
  )
}

export function PageIntro({
  title,
  eyebrow,
  actions,
  children,
}: {
  title: string
  eyebrow?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-xs font-semibold tracking-[0.08em] text-accent-ink uppercase">{eyebrow}</p>}
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.025em] text-navy-950 sm:text-[32px]">
          {title}
        </h1>
        {children && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-navy-500">{children}</p>}
      </div>
      {actions}
    </div>
  )
}

/** Small uppercase label used to title groups of fields or table sections. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx('text-[11px] font-semibold tracking-[0.08em] text-navy-500 uppercase', className)}>{children}</p>
  )
}
