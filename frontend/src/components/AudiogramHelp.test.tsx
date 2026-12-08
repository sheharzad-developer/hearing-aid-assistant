import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { BC_MASKING_NOTE } from '../lib/audiogram'
import { axeViolations } from '../test/axe'
import { AudiogramHelp } from './AudiogramHelp'

const TITLE = 'How to read this audiogram'

function setup(props: Partial<Parameters<typeof AudiogramHelp>[0]> = {}) {
  const utils = render(<AudiogramHelp boneNotMeasuredHz={[250, 8000]} {...props} />)
  const button = screen.getByRole('button', { name: TITLE })
  return { ...utils, button, user: userEvent.setup() }
}

function panel() {
  return screen.getByRole('region', { name: TITLE })
}

describe('AudiogramHelp', () => {
  it('renders a heading containing a collapsed disclosure button by default', () => {
    const { button } = setup()
    expect(screen.getByRole('heading', { level: 2, name: TITLE })).toContainElement(button)
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    const region = document.getElementById(button.getAttribute('aria-controls')!)
    expect(region).not.toBeNull()
    expect(region).not.toBeVisible()
    expect(screen.queryByRole('region', { name: TITLE })).toBeNull()
  })

  it('expands and collapses on click, keeping aria-expanded in sync', async () => {
    const { button, user } = setup()
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(panel()).toBeVisible()
    expect(panel()).toHaveAttribute('id', button.getAttribute('aria-controls'))
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: TITLE })).toBeNull()
  })

  it('is reachable with Tab and toggles with Enter and Space', async () => {
    const { button, user } = setup()
    await user.tab()
    expect(button).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard(' ')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard(' ')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveFocus()
  })

  it('can start open', () => {
    const { button } = setup({ defaultOpen: true })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(panel()).toBeVisible()
  })

  it('uses sub-headings for each topic', () => {
    setup({ defaultOpen: true })
    const headings = within(panel())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(headings).toEqual([
      'Horizontal axis: frequency (Hz)',
      'Vertical axis: threshold (dB HL)',
      'Why higher numbers are drawn lower',
      'Air-conduction symbols',
      'Bone-conduction symbols',
      'Pure-tone average (PTA)',
      'Bone conduction at the lowest and highest frequencies',
      'Missing measurements',
    ])
  })

  it('explains the axes, the inverted scale and the symbols used by the chart', () => {
    setup({ defaultOpen: true })
    const text = panel().textContent ?? ''
    expect(text).toMatch(/250 Hz\)/)
    expect(text).toMatch(/8000 Hz\)/)
    expect(text).toContain('decibels hearing level (dB HL)')
    expect(text).toMatch(/−10 dB HL is at the top and 120 dB HL at the bottom/)
    expect(text).toMatch(/higher threshold means the tone had to be louder/i)
    expect(text).toContain('O (red), right ear, air conduction')
    expect(text).toContain('X (blue), left ear, air conduction')
    expect(text).toContain('[ (red), right ear, bone conduction')
    expect(text).toContain('] (blue), left ear, bone conduction')
    expect(text).toContain(BC_MASKING_NOTE)
  })

  it('states the exact PTA frequencies and that PTA comes from the dataset', () => {
    setup({ defaultOpen: true })
    const pta = screen.getByRole('heading', { name: 'Pure-tone average (PTA)' }).parentElement!
    expect(pta).toHaveTextContent('average of the thresholds at 500, 1000 and 2000 Hz')
    expect(pta).toHaveTextContent(/does not calculate PTA itself/)
  })

  it('names the frequencies without bone conduction from the data it is given', () => {
    const { unmount } = setup({ defaultOpen: true })
    expect(panel()).toHaveTextContent('no bone-conduction measurements at 250 and 8000 Hz')
    unmount()
    setup({ defaultOpen: true, boneNotMeasuredHz: [8000] })
    expect(panel()).toHaveTextContent('no bone-conduction measurements at 8000 Hz')
    expect(panel()).not.toHaveTextContent('250 and 8000')
  })

  it('says missing values are not zero, not estimated and not normal', () => {
    setup({ defaultOpen: true })
    const missing = screen.getByRole('heading', { name: 'Missing measurements' }).parentElement!
    expect(missing).toHaveTextContent('never drawn as 0 dB HL')
    expect(missing).toHaveTextContent('does not estimate or fill in a value')
    expect(missing).toHaveTextContent('should not be read as normal')
  })

  it('stays educational: a disclaimer and no classification or treatment advice', () => {
    setup({ defaultOpen: true })
    const text = panel().textContent ?? ''
    expect(text).toMatch(/educational purposes only/)
    expect(text).toMatch(/not a diagnosis/)
    for (const word of [
      /\bmild\b/i,
      /\bmoderate\b/i,
      /\bsevere\b/i,
      /\bprofound\b/i,
      /conductive/i,
      /sensorineural/i,
    ]) {
      expect(text).not.toMatch(word)
    }
    expect(text).not.toMatch(/\bgain\b|\bfitting\b|you should/i)
  })

  it('has no axe violations when collapsed or expanded', async () => {
    const { container, button, user } = setup()
    expect(await axeViolations(container)).toEqual([])
    await user.click(button)
    expect(await axeViolations(container)).toEqual([])
  })
})
