import { expect, test, type Page } from '@playwright/test'
import { openPage } from './helpers'

const isNarrow = (page: Page) => (page.viewportSize()?.width ?? 1440) < 1024

/** The focused element must show a visible focus indicator (outline or box-shadow ring). */
async function expectVisibleFocus(page: Page) {
  const style = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return null
    const cs = getComputedStyle(el)
    return { tag: el.tagName, outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth), shadow: cs.boxShadow }
  })
  expect(style, 'something should have focus').not.toBeNull()
  const visible = (style!.outline !== 'none' && style!.width > 0) || (style!.shadow && style!.shadow !== 'none')
  expect(visible, `focus indicator on ${style!.tag}`).toBeTruthy()
}

test('skip link is the first Tab stop, is visible when focused, and moves focus to main', async ({
  page,
  browserName,
}) => {
  // WebKit only tabs to links when "Tab highlights each item" is on, which Playwright cannot toggle.
  test.skip(browserName === 'webkit', 'WebKit skips links on Tab by default')
  await openPage(page, '/', 'Your hearing data, clearly understood.')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to main content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await expectVisibleFocus(page)
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})

test('keyboard focus is always visible while tabbing through the Dataset Explorer', async ({ page }) => {
  await openPage(page, '/dataset', 'Explore the dataset')
  await page.getByLabel('Excel row').focus()
  for (let i = 0; i < 8; i++) {
    await expectVisibleFocus(page)
    await page.keyboard.press('Tab')
  }
})

test('navigation works by keyboard (mobile drawer on narrow screens, sidebar otherwise)', async ({
  page,
  browserName,
}) => {
  await openPage(page, '/', 'Your hearing data, clearly understood.')
  if (isNarrow(page)) {
    const menu = page.getByRole('button', { name: 'Open menu' })
    await menu.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Navigation' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Close menu' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(menu).toBeFocused()
    await page.keyboard.press('Enter')
    await dialog.getByRole('link', { name: 'Dataset Explorer' }).click()
    await expect(dialog).toBeHidden()
  } else {
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dataset Explorer' })
    if (browserName === 'webkit') await link.click()
    else {
      await link.focus()
      await page.keyboard.press('Enter')
    }
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Explore the dataset' })).toBeVisible()
  if (isNarrow(page)) {
    // The sidebar is hidden on narrow screens; reopen the drawer to check the active item.
    await page.getByRole('button', { name: 'Open menu' }).click()
    const dialog = page.getByRole('dialog', { name: 'Navigation' })
    await expect(dialog.getByRole('link', { name: 'Dataset Explorer' })).toHaveAttribute('aria-current', 'page')
  } else {
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Dataset Explorer' })).toHaveAttribute('aria-current', 'page')
  }
})

test('reduced motion: no running animations when the OS asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPage(page, '/', 'Your hearing data, clearly understood.')
  const long = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => {
        const t = a.effect?.getTiming()
        return typeof t?.duration === 'number' && t.duration > 1 && (t.iterations ?? 1) > 1
      })
      .map((a) => (a as CSSAnimation).animationName ?? 'animation'),
  )
  expect(long).toEqual([])
})

test('audiogram: real measurements, no bone conduction at 250/8000 Hz, controls hide series', async ({ page }) => {
  await openPage(page, '/audiogram?row=69', 'Pure Tone Audiogram')
  const chart = page.getByRole('img', { name: 'Audiogram for Excel row 69' })
  const hz = (series: string) =>
    chart.locator(`[data-series="${series}"]`).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-hz'))))
  // Row 69, right ear, from the raw spreadsheet: AC 250–8000 = 5,5,0,0,-5,-5; BC 500–4000 = -5,-10,0,-5.
  const db = (series: string) =>
    chart
      .locator(`[data-series="${series}"]`)
      .evaluateAll((els) => els.map((e) => [Number(e.getAttribute('data-hz')), Number(e.getAttribute('data-db'))]))
  expect((await db('rightAC')).sort((a, b) => a[0] - b[0])).toEqual([
    [250, 5],
    [500, 5],
    [1000, 0],
    [2000, 0],
    [4000, -5],
    [8000, -5],
  ])
  expect((await db('rightBC')).sort((a, b) => a[0] - b[0])).toEqual([
    [500, -5],
    [1000, -10],
    [2000, 0],
    [4000, -5],
  ])
  for (const f of [...(await hz('rightBC')), ...(await hz('leftBC'))]) expect([250, 8000]).not.toContain(f)

  await page.getByRole('checkbox', { name: 'Bone conduction' }).uncheck()
  await expect(chart.locator('[data-series$="BC"]')).toHaveCount(0)
  await page.getByRole('group', { name: 'Ears shown' }).getByRole('button', { name: 'right' }).click()
  await expect(chart.locator('[data-series="leftAC"]')).toHaveCount(0)
  await expect(chart.locator('[data-series="rightAC"]')).toHaveCount(6)
  await expect(page.getByText(/does not record whether masking was used/)).toBeVisible()
})

test('dataset explorer: age filter, empty result and pagination against the real API', async ({ page }) => {
  await openPage(page, '/dataset', 'Explore the dataset')
  await expect(page.getByText(/^323 records · page 1 of 13/)).toBeVisible()
  await page.getByRole('button', { name: /next/i }).click()
  await expect(page.getByText(/page 2 of 13/)).toBeVisible()
  await page.getByLabel('Min age').fill('60')
  await page.getByLabel('Max age').fill('70')
  await page.getByRole('button', { name: /apply/i }).click()
  await expect(page.getByText(/^40 records · page 1 of 2/)).toBeVisible()
  await page.getByLabel('Min age').fill('119')
  await page.getByLabel('Max age').fill('')
  await page.getByRole('button', { name: /apply/i }).click()
  await expect(page.getByText('No records match these filters.')).toBeVisible()
})

test('speech analysis: example input returns the model estimate from the API', async ({ page }) => {
  await openPage(page, '/speech-discrimination', 'Speech Discrimination Analysis')
  await page.getByRole('button', { name: /load example/i }).click()
  const response = page.waitForResponse((r) => r.url().endsWith('/api/predict') && r.request().method() === 'POST')
  await page.getByRole('button', { name: /estimate speech discrimination/i }).click()
  const body = await (await response).json()
  const shown = body.predicted_speech_discrimination_right_pct.toFixed(1)
  // The number and its % sign are separate elements; match the paragraph that holds both.
  await expect(page.locator('p', { hasText: new RegExp(`^${shown.replace('.', '\\.')}\\s*%$`) })).toBeVisible()
})

test('downloads a PDF report of the audiogram shown, generated in the browser', async ({ page }) => {
  await openPage(page, '/audiogram?row=69', 'Pure Tone Audiogram')
  // Only the app's own origin may be contacted while the report is built (no external PDF service).
  const origins = new Set<string>()
  page.on('request', (r) => origins.add(new URL(r.url()).origin))
  const button = page.getByRole('button', { name: 'Download PDF Report' })
  await expect(button).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  expect(download.suggestedFilename()).toMatch(/^hearing-assistant-audiogram-row-69-\d{4}-\d{2}-\d{2}\.pdf$/)
  const path = await download.path()
  const { readFileSync } = await import('node:fs')
  const bytes = readFileSync(path!)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(bytes.length).toBeGreaterThan(10_000)
  const text = bytes.toString('latin1')
  expect(text).toContain('(Excel source row: 69')
  expect(text).toContain('(Not measured) Tj')
  await expect(page.getByRole('status').filter({ hasText: 'PDF created' })).toBeVisible()
  expect([...origins].every((o) => o === new URL(page.url()).origin)).toBe(true)
})
