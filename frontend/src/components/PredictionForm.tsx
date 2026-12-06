import { Eraser, FlaskConical, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { featureKind, featureLabel, featureUnit } from '../lib/features'
import { validatePredictionInputs, type InputLimits } from '../lib/validation'
import { cx } from '../lib/cx'
import { Button } from './ui'

interface Props {
  features: string[]
  limits: InputLimits
  trainingRanges: Record<string, [number, number]>
  initialValues?: Record<string, number>
  exampleValues?: Record<string, number>
  submitting?: boolean
  disabled?: boolean
  onSubmit: (values: Record<string, number>) => void
  onChange?: (raw: Record<string, string>) => void
}

function toRaw(values: Record<string, number> | undefined, features: string[]): Record<string, string> {
  return Object.fromEntries(features.map((f) => [f, values && f in values ? String(values[f]) : '']))
}

/**
 * Form for exactly the model's features (names and order from backend metadata).
 * Inputs are text fields so the user's entry is never altered by the browser.
 */
export function PredictionForm({
  features,
  limits,
  trainingRanges,
  initialValues,
  exampleValues,
  submitting,
  disabled,
  onSubmit,
  onChange,
}: Props) {
  const [raw, setRaw] = useState<Record<string, string>>(() => toRaw(initialValues, features))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [attempted, setAttempted] = useState(false)

  const update = (next: Record<string, string>) => {
    setRaw(next)
    onChange?.(next)
    if (attempted) setErrors(validatePredictionInputs(next, features, limits).errors)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setAttempted(true)
    const result = validatePredictionInputs(raw, features, limits)
    setErrors(result.errors)
    if (result.values) onSubmit(result.values)
  }

  const groups = [
    {
      title: 'Personal measurement context',
      note: 'Age at the time of the hearing measurements.',
      items: features.filter((f) => featureKind(f) === 'age'),
    },
    {
      title: 'Air conduction thresholds',
      note: 'Right ear, in dB HL, at each test frequency.',
      items: features.filter((f) => featureKind(f) === 'ac'),
    },
    {
      title: 'Bone conduction thresholds',
      note: 'Bone conduction was only measured at 500–4000 Hz, so there are no 250 or 8000 Hz fields.',
      items: features.filter((f) => featureKind(f) === 'bc'),
    },
  ]
  const errorCount = Object.keys(errors).length

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Speech discrimination prediction form">
      <div className="divide-y divide-line">
        {groups.map((group, i) => (
          <fieldset key={group.title} className="py-5 first:pt-0">
            <legend className="float-left flex w-full items-center gap-2.5 text-[15px] font-semibold tracking-[-0.01em] text-navy-950">
              <span
                className="flex size-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white tabular-nums"
                aria-hidden
              >
                {i + 1}
              </span>
              {group.title}
            </legend>
            {group.note && <p className="clear-left pt-1 pl-[34px] text-[13px] text-navy-500">{group.note}</p>}
            <div className="clear-left mt-3.5 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
              {group.items.map((name) => {
                const error = errors[name]
                const range = trainingRanges[name]
                const id = `field-${name}`
                return (
                  <div key={name}>
                    <label htmlFor={id} className="block text-[13px] font-medium text-navy-800">
                      {featureLabel(name)}
                    </label>
                    <div
                      className={cx(
                        'mt-1 flex items-center rounded-lg border bg-white focus-within:ring-2',
                        error
                          ? 'border-red-400 focus-within:ring-red-200'
                          : 'border-line-strong focus-within:ring-blue-100',
                      )}
                    >
                      <input
                        id={id}
                        name={name}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={raw[name] ?? ''}
                        disabled={disabled}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? `${id}-error` : `${id}-hint`}
                        onChange={(e) => update({ ...raw, [name]: e.target.value })}
                        className="h-9 w-full min-w-0 rounded-lg bg-transparent px-3 text-sm text-navy-950 tabular-nums outline-none placeholder:text-navy-400 disabled:text-navy-400"
                        placeholder={featureKind(name) === 'age' ? 'e.g. 45' : 'e.g. 20'}
                      />
                      <span className="pr-3 text-xs whitespace-nowrap text-navy-500">{featureUnit(name)}</span>
                    </div>
                    {error ? (
                      <p id={`${id}-error`} className="mt-1 text-xs text-red-700">
                        {error}
                      </p>
                    ) : (
                      <p id={`${id}-hint`} className="mt-1 text-xs text-navy-500">
                        {range ? `Training data: ${range[0]} to ${range[1]}` : ' '}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>

      {errorCount > 0 && (
        <p role="alert" className="mt-5 text-sm text-red-700">
          Please fix {errorCount} field{errorCount > 1 ? 's' : ''} before predicting.
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-line pt-5">
        <Button type="submit" variant="primary" loading={submitting} disabled={disabled}>
          <Sparkles className="size-4" aria-hidden />
          {submitting ? 'Estimating…' : 'Estimate speech discrimination'}
        </Button>
        {exampleValues && (
          <Button
            type="button"
            onClick={() => update(toRaw(exampleValues, features))}
            disabled={disabled || submitting}
          >
            <FlaskConical className="size-4" aria-hidden /> Load example
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setAttempted(false)
            setErrors({})
            update(toRaw(undefined, features))
          }}
          disabled={disabled || submitting}
        >
          <Eraser className="size-4" aria-hidden /> Clear
        </Button>
      </div>
    </form>
  )
}
