import { expect, test } from '@playwright/test'
import { openPage } from './helpers'

// The pages must show exactly what the API returns: no hardcoded or rounded-away metrics.
const f2 = (n: number) => n.toFixed(2)

test('Model Insights shows the metadata metrics, every model row and every limitation', async ({ page, request }) => {
  const meta = await (await request.get('/api/model/metadata')).json()
  await openPage(page, '/model', 'How the model was built')
  const cv = meta.primary_performance

  // Summary stat cards (the comparison table also has "CV MAE" headers, so exclude cards with tables).
  const card = (label: string) =>
    page
      .locator('section')
      .filter({ has: page.getByText(label, { exact: true }) })
      .filter({ hasNot: page.getByRole('table') })
      .first()
  await expect(card('CV MAE')).toContainText(f2(cv.MAE_mean))
  await expect(card('CV MAE')).toContainText(`± ${f2(cv.MAE_std)}`)
  await expect(card('CV RMSE')).toContainText(f2(cv.RMSE_mean))
  await expect(card('CV RMSE')).toContainText(`± ${f2(cv.RMSE_std)}`)
  await expect(page.getByText(meta.model_type, { exact: true }).first()).toBeVisible()

  const table = page.getByRole('table', { name: 'Cross-validation metrics by model' })
  for (const row of meta.model_comparison) {
    const tr = table.getByRole('row').filter({ hasText: row.model })
    await expect(tr).toContainText(f2(row.cv_mae))
    await expect(tr).toContainText(f2(row.cv_rmse))
  }

  expect(meta.limitations.length).toBeGreaterThan(0)
  for (const item of meta.limitations) await expect(page.getByText(item, { exact: true })).toBeAttached()

  if (meta.feature_importance) {
    await expect(page.getByText(`${meta.feature_importance.model} · not the selected model`)).toBeVisible()
  }
})

test('Overview and About show the dataset counts and CV metrics from /api/overview', async ({ page, request }) => {
  const ov = await (await request.get('/api/overview')).json()
  await openPage(page, '/', 'Your hearing data, clearly understood.')
  const metrics = page.getByRole('region', { name: 'Key metrics' })
  await expect(metrics).toContainText(String(ov.total_records))
  await expect(metrics).toContainText(f2(ov.cv_metrics.MAE_mean))
  await expect(metrics).toContainText(f2(ov.cv_metrics.RMSE_mean))
  await expect(metrics).toContainText(ov.model_type)

  // The disclaimer RMSE must match the metadata, not the hardcoded fallback.
  await expect(page.getByRole('note', { name: 'Educational disclaimer' })).toContainText(
    `approximately ${f2(ov.cv_metrics.RMSE_mean)} percentage points`,
  )

  await openPage(page, '/about', 'About Hearing Assistant')
  await expect(page.getByText(new RegExp(`${ov.raw_records} rows per ear`))).toBeVisible()
  await expect(page.locator('strong', { hasText: new RegExp(`^${ov.total_records}$`) })).toBeVisible()
})

test('audiogram never shows bone conduction at frequencies the API lists as not measured', async ({
  page,
  request,
}) => {
  // Several records across the dataset, including the youngest and oldest.
  const rows = [2, 69, 150, 260, 325]
  for (const row of rows) {
    const api = await (await request.get(`/api/participants/${row}/audiogram`)).json()
    await openPage(page, `/audiogram?row=${row}`, 'Pure Tone Audiogram')
    const chart = page.getByRole('img', { name: `Audiogram for Excel row ${row}` })
    const drawnBc = await chart
      .locator('[data-series$="BC"]')
      .evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-hz'))))
    for (const hz of api.bone_conduction_not_measured_hz) expect(drawnBc).not.toContain(hz)
    expect(drawnBc.length).toBe(api.right.bone_conduction.length + api.left.bone_conduction.length)
    // The legend states that masking status is unknown.
    await expect(page.getByText(/does not record whether masking was used/)).toBeVisible()
    await expect(page.getByText(/\bmasked\b(?! \(or unmasked\))/i)).toHaveCount(0)
  }
})
