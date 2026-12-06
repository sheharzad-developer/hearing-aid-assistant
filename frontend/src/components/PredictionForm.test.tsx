import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EXAMPLE, FEATURES, LIMITS, METADATA } from '../test/fixtures'
import { Disclaimer } from './Disclaimer'
import { PredictionForm } from './PredictionForm'

function setup(onSubmit = vi.fn()) {
  render(
    <PredictionForm
      features={FEATURES}
      limits={LIMITS}
      trainingRanges={METADATA.feature_input_ranges_in_training_data}
      exampleValues={EXAMPLE}
      onSubmit={onSubmit}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('PredictionForm', () => {
  it('renders exactly the model features: age, 6 AC and 4 BC fields', () => {
    setup()
    expect(screen.getAllByRole('textbox')).toHaveLength(11)
    expect(screen.getByLabelText('Age')).toBeInTheDocument()
    expect(screen.getByLabelText('Air conduction · 250 Hz')).toBeInTheDocument()
    expect(screen.getByLabelText('Bone conduction · 500 Hz')).toBeInTheDocument()
    expect(screen.queryByLabelText('Bone conduction · 250 Hz')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Bone conduction · 8 kHz')).not.toBeInTheDocument()
  })

  it('blocks submission and shows errors for empty fields', async () => {
    const { onSubmit, user } = setup()
    await user.click(screen.getByRole('button', { name: /estimate/i }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getAllByText('Required')).toHaveLength(11)
    expect(screen.getByRole('alert')).toHaveTextContent('Please fix 11 fields')
  })

  it('rejects out-of-range and non-numeric values', async () => {
    const { onSubmit, user } = setup()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.clear(screen.getByLabelText('Age'))
    await user.type(screen.getByLabelText('Age'), '130')
    await user.clear(screen.getByLabelText('Air conduction · 1 kHz'))
    await user.type(screen.getByLabelText('Air conduction · 1 kHz'), 'Infinity')
    await user.click(screen.getByRole('button', { name: /estimate/i }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Age must be 0–120 years')).toBeInTheDocument()
    expect(screen.getByLabelText('Air conduction · 1 kHz')).toHaveAttribute('aria-invalid', 'true')
  })

  it('submits the exact typed values when valid', async () => {
    const { onSubmit, user } = setup()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.clear(screen.getByLabelText('Air conduction · 500 Hz'))
    await user.type(screen.getByLabelText('Air conduction · 500 Hz'), '22.5')
    await user.click(screen.getByRole('button', { name: /estimate/i }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0]).toEqual({ ...EXAMPLE, AC_500_Right: 22.5 })
  })

  it('clears all fields', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: /load example/i }))
    await user.click(screen.getByRole('button', { name: /clear/i }))
    expect(screen.getByLabelText('Age')).toHaveValue('')
  })
})

describe('Disclaimer', () => {
  it('shows the required warning with the metadata RMSE', () => {
    render(<Disclaimer rmse={9.3434} />)
    expect(screen.getByRole('note')).toHaveTextContent(
      'Educational prototype only. Predictions are estimates from a limited research dataset and must not be used for diagnosis, screening, treatment, or hearing-aid settings.',
    )
    expect(screen.getByRole('note')).toHaveTextContent('approximately 9.34 percentage points')
  })
})
