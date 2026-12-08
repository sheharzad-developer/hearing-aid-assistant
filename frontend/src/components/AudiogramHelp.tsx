import { ChevronDown, CircleHelp } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { BC_MASKING_NOTE, type SeriesKey } from '../lib/audiogram'
import { cx } from '../lib/cx'
import { LegendSymbol } from './AudiogramChart'
import { Card } from './ui'

/** Frequencies whose thresholds the dataset's stored PTA values average (verified in src/data/clean_data.py). */
const PTA_FREQUENCIES_HZ = [500, 1000, 2000] as const

function joinAnd(values: readonly number[]) {
  if (values.length <= 1) return values.join('')
  return `${values.slice(0, -1).join(', ')} and ${values[values.length - 1]}`
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[13px] font-semibold text-navy-950">{title}</h3>
      <div className="space-y-1.5 text-[13px] leading-relaxed text-navy-700">{children}</div>
    </section>
  )
}

function SymbolRow({ series, label }: { series: SeriesKey; label: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <LegendSymbol series={series} />
      <span>{label}</span>
    </li>
  )
}

/**
 * Collapsible, educational explanation of how to read the audiogram chart.
 * It describes the chart's own conventions only: no classification, diagnosis or recommendation.
 */
export function AudiogramHelp({
  boneNotMeasuredHz,
  defaultOpen = false,
}: {
  /** Frequencies with no bone-conduction measurement, as reported by the API. */
  boneNotMeasuredHz: readonly number[]
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const buttonId = useId()
  const notMeasured = boneNotMeasuredHz.length > 0 ? `${joinAnd(boneNotMeasuredHz)} Hz` : null

  return (
    <Card>
      <h2 className="text-[15px] font-semibold text-navy-950">
        <button
          id={buttonId}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2.5 rounded-xl px-5 py-3.5 text-left hover:bg-canvas"
        >
          <CircleHelp className="size-4 shrink-0 text-navy-500" aria-hidden />
          <span className="flex-1">How to read this audiogram</span>
          <ChevronDown
            className={cx('size-4 shrink-0 text-navy-500 transition-transform', open && 'rotate-180')}
            aria-hidden
          />
        </button>
      </h2>
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className="space-y-5 border-t border-line px-5 py-4"
      >
        {open && (
          <>
            <p className="rounded-lg bg-canvas px-3 py-2 text-xs leading-relaxed text-navy-600">
              This guide explains the chart for educational purposes only. It is not a diagnosis, does not classify
              hearing, and does not recommend treatment or hearing-aid settings. Talk to a qualified audiologist about
              any individual result.
            </p>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Section title="Horizontal axis: frequency (Hz)">
                <p>
                  Each position across the chart is a test tone, from low pitch on the left (250 Hz) to high pitch on
                  the right (8000 Hz). The tones are spaced by octave, so each step doubles the frequency.
                </p>
              </Section>

              <Section title="Vertical axis: threshold (dB HL)">
                <p>
                  The vertical axis is labelled “Hearing level (dB HL)”. A threshold is the quietest level, in decibels
                  hearing level (dB HL), at which a tone was heard during the test. A smaller number means a quieter
                  sound was heard.
                </p>
              </Section>

              <Section title="Why higher numbers are drawn lower">
                <p>
                  The vertical axis is inverted: −10 dB HL is at the top and 120 dB HL at the bottom. A higher threshold
                  means the tone had to be louder to be heard, so it is drawn further down the chart. This is the
                  standard audiogram layout.
                </p>
              </Section>

              <Section title="Air-conduction symbols">
                <p>Air conduction is tested with sound through headphones or earphones.</p>
                <ul className="space-y-1.5">
                  <SymbolRow series="rightAC" label="O (red), right ear, air conduction" />
                  <SymbolRow series="leftAC" label="X (blue), left ear, air conduction" />
                </ul>
              </Section>

              <Section title="Bone-conduction symbols">
                <p>Bone conduction is tested with a small vibrator placed behind the ear.</p>
                <ul className="space-y-1.5">
                  <SymbolRow series="rightBC" label="[ (red), right ear, bone conduction" />
                  <SymbolRow series="leftBC" label="] (blue), left ear, bone conduction" />
                </ul>
                <p className="text-xs text-navy-500">{BC_MASKING_NOTE}</p>
              </Section>

              <Section title="Pure-tone average (PTA)">
                <p>
                  PTA is the average of the thresholds at {joinAnd(PTA_FREQUENCIES_HZ)} Hz, shown separately for air and
                  bone conduction in each ear.
                </p>
                <p>
                  The app does not calculate PTA itself. It shows the value stored in the source dataset, which matches
                  the average of those three frequencies for every air-conduction record and about 98% of
                  bone-conduction records.
                </p>
              </Section>

              <Section title="Bone conduction at the lowest and highest frequencies">
                {notMeasured ? (
                  <p>
                    The dataset has no bone-conduction measurements at {notMeasured}, so nothing is drawn there and the
                    table shows “—”. Bone conduction is often tested over a narrower range than air conduction, but the
                    dataset does not record why these frequencies were left out.
                  </p>
                ) : (
                  <p>Bone conduction is drawn only at frequencies where it was measured.</p>
                )}
              </Section>

              <Section title="Missing measurements">
                <p>
                  A measurement that is not in the record is shown as “—” (not measured) in the tables and is left off
                  the chart. It is never drawn as 0 dB HL, and the app does not estimate or fill in a value from nearby
                  frequencies. Where an air-conduction value is missing, the line joining the symbols runs straight from
                  the measured point on one side to the measured point on the other. That line is not a measurement at
                  the missing frequency.
                </p>
                <p>
                  A missing measurement says nothing about hearing at that frequency. It should not be read as normal.
                </p>
              </Section>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}
