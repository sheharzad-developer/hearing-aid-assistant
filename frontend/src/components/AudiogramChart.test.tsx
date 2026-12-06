import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { audiogram } from '../test/fixtures'
import { AudiogramChart } from './AudiogramChart'

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  const { FixedSizeContainer } = await import('../test/recharts')
  return { ...actual, ResponsiveContainer: FixedSizeContainer }
})

function marks(series: string) {
  const chart = screen.getByRole('img', { name: 'Test audiogram' })
  return [...chart.querySelectorAll(`[data-series="${series}"]`)].map((el) => Number(el.getAttribute('data-hz')))
}

describe('AudiogramChart', () => {
  it('draws exactly the measured points for each series', () => {
    render(<AudiogramChart data={audiogram(10)} ariaLabel="Test audiogram" />)
    expect(marks('rightAC').sort((a, b) => a - b)).toEqual([250, 500, 1000, 2000, 8000])
    expect(marks('leftAC').sort((a, b) => a - b)).toEqual([250, 500, 1000, 2000, 4000, 8000])
    expect(marks('rightBC').sort((a, b) => a - b)).toEqual([500, 1000, 2000, 4000])
    expect(marks('leftBC').sort((a, b) => a - b)).toEqual([500, 1000, 2000, 4000])
  })

  it('never draws bone conduction at 250 Hz or 8000 Hz', () => {
    render(<AudiogramChart data={audiogram(10)} ariaLabel="Test audiogram" />)
    for (const hz of [...marks('rightBC'), ...marks('leftBC')]) {
      expect([250, 8000]).not.toContain(hz)
    }
  })

  it('leaves a missing measurement missing instead of filling it in', () => {
    render(<AudiogramChart data={audiogram(10)} ariaLabel="Test audiogram" />)
    // Right AC at 4000 Hz is absent from the fixture; nothing may be drawn there.
    expect(marks('rightAC')).not.toContain(4000)
  })

  it('describes every plotted value for screen readers', () => {
    render(<AudiogramChart data={audiogram(10)} ariaLabel="Test audiogram" />)
    const chart = screen.getByRole('img', { name: 'Test audiogram' })
    expect(chart).toHaveAccessibleDescription(/Right ear · air conduction: 250Hz 15 dB HL, 500Hz 20 dB HL/)
    expect(chart).toHaveAccessibleDescription(
      /Left ear · bone conduction: 500Hz 5 dB HL, 1kHz 10 dB HL, 2kHz 15 dB HL, 4kHz 30 dB HL\./,
    )
    expect(chart).not.toHaveAccessibleDescription(/Right ear · air conduction:[^.]*4kHz/)
  })

  it('omits hidden series without altering the others', () => {
    render(
      <AudiogramChart
        data={audiogram(10)}
        ariaLabel="Test audiogram"
        hidden={new Set(['rightBC', 'leftBC'] as const)}
      />,
    )
    expect(marks('rightBC')).toEqual([])
    expect(marks('leftBC')).toEqual([])
    expect(marks('rightAC')).toHaveLength(5)
  })

  it('uses an inverted dB axis and octave frequency ticks', () => {
    render(<AudiogramChart data={audiogram(10)} ariaLabel="Test audiogram" />)
    const chart = screen.getByRole('img', { name: 'Test audiogram' })
    for (const tick of ['250', '500', '1k', '2k', '4k', '8k']) expect(within(chart).getByText(tick)).toBeInTheDocument()
    const y = (label: string) => Number(within(chart).getByText(label).closest('text')!.getAttribute('y'))
    // Reversed axis: -10 dB HL is drawn above (smaller y) 120 dB HL.
    expect(y('-10')).toBeLessThan(y('120'))
    // Logarithmic frequency axis: every octave gets the same horizontal distance.
    const x = (label: string) => Number(within(chart).getByText(label).closest('text')!.getAttribute('x'))
    const gaps = ['500', '1k', '2k', '4k', '8k'].map((t, i) => x(t) - x(['250', '500', '1k', '2k', '4k'][i]))
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 0)
  })
})
