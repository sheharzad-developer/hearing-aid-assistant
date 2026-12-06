import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { buildSeries } from '../lib/audiogram'
import { AudiogramLegend } from './AudiogramChart'

const series = buildSeries({
  right: { air_conduction: [{ frequency_hz: 500, db_hl: 20 }], bone_conduction: [{ frequency_hz: 500, db_hl: 10 }] },
  left: { air_conduction: [{ frequency_hz: 500, db_hl: 25 }], bone_conduction: [] },
})

describe('AudiogramLegend', () => {
  it('is static text when no toggle handler is given', () => {
    render(<AudiogramLegend series={series} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders toggle buttons that report pressed state and call back with the series key', async () => {
    const onToggle = vi.fn()
    render(<AudiogramLegend series={series} hidden={new Set(['leftAC'] as const)} onToggle={onToggle} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(series.length)
    const left = buttons.find((b) => b.textContent?.includes('Left ear · air conduction'))!
    const right = buttons.find((b) => b.textContent?.includes('Right ear · air conduction'))!
    expect(left).toHaveAttribute('aria-pressed', 'false')
    expect(right).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(right)
    expect(onToggle).toHaveBeenCalledWith('rightAC')
  })
})
