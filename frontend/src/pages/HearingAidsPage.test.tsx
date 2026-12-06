import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HearingAidsPage } from './HearingAidsPage'

describe('HearingAidsPage', () => {
  it('shows how hearing aids work and the four common styles', () => {
    render(<HearingAidsPage />)
    expect(screen.getByRole('heading', { name: 'Hearing aids' })).toBeInTheDocument()
    for (const part of ['Microphone', 'Processor / amplifier', 'Speaker (receiver)']) {
      expect(screen.getByText(part)).toBeInTheDocument()
    }
    for (const style of [
      'Behind-the-Ear (BTE)',
      'Receiver-in-the-Ear / Canal (RITE / RIC)',
      'In-the-Ear (ITE)',
      'In-the-Canal / Completely-in-the-Canal (ITC / CIC)',
    ]) {
      expect(screen.getByText(style)).toBeInTheDocument()
    }
    expect(screen.getByText(/Personal sound amplification products/)).toBeInTheDocument()
  })

  it('shows both hearing-aid photos with descriptive alt text', () => {
    render(<HearingAidsPage />)
    expect(screen.getByRole('img', { name: /A blue behind-the-ear hearing aid/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /A pair of grey behind-the-ear hearing aids/ })).toBeInTheDocument()
    expect(screen.getByText(/not an endorsement or recommendation/)).toBeInTheDocument()
  })

  it('shows the how-it-works diagram and one labelled illustration per style', () => {
    render(<HearingAidsPage />)
    expect(screen.getByRole('img', { name: /Diagram of a hearing aid/ })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: /^Illustration of a .* hearing aid on an ear$/ })).toHaveLength(4)
  })

  it('links to the NIDCD and FDA reference pages in a new tab', () => {
    render(<HearingAidsPage />)
    const nidcd = screen.getByRole('link', { name: /Hearing Aids — Styles\/Types & How They Work/ })
    expect(nidcd).toHaveAttribute('href', 'https://www.nidcd.nih.gov/health/hearing-aids')
    expect(nidcd).toHaveAttribute('target', '_blank')
    expect(nidcd).toHaveAttribute('rel', 'noreferrer')
    expect(screen.getByRole('link', { name: /OTC Hearing Aids: What You Should Know/ })).toHaveAttribute(
      'href',
      'https://www.fda.gov/medical-devices/hearing-aids/otc-hearing-aids-what-you-should-know',
    )
  })

  it('states that the app does not recommend hearing aids or settings', () => {
    render(<HearingAidsPage />)
    expect(screen.getByRole('note')).toHaveTextContent(
      /does not model hearing aids, recommend a style, or estimate hearing-aid settings/i,
    )
  })
})
