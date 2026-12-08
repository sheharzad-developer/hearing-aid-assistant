import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openPage, PAGES, runAxe } from './helpers'

// Every page at every viewport in every browser: no serious or critical axe violations, and no
// horizontal page overflow. Moderate/minor findings are written to test-results/axe/ for review.
for (const { path, heading } of PAGES) {
  test(`axe + layout: ${path}`, async ({ page }, info) => {
    await openPage(page, path, heading)

    // The compact disclaimer is on every page, visible without scrolling, above the page heading.
    const note = page.getByRole('note', { name: 'Educational disclaimer' })
    await expect(note).toBeVisible()
    await expect(note).toBeInViewport()
    await expect(note).toContainText('must not be used for diagnosis, screening, treatment, or hearing-aid settings')
    const noteBox = (await note.boundingBox())!
    const h1Box = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(h1Box.y)

    const results = await runAxe(page)
    const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    mkdirSync('test-results/axe', { recursive: true })
    writeFileSync(
      `test-results/axe/${info.project.name}${path === '/' ? '-overview' : path.replace(/\//g, '-')}.json`,
      JSON.stringify(
        results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => n.target),
        })),
        null,
        2,
      ),
    )
    expect(
      blocking.map((v) => `${v.impact}: ${v.id} (${v.help}) → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([])

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0)
  })
}

// The collapsible "How to read this audiogram" guide: keyboard operable, and still free of blocking axe
// violations and horizontal overflow once expanded.
test('axe + layout: audiogram guide expanded', async ({ page }) => {
  await openPage(page, '/audiogram', 'Pure Tone Audiogram')
  const toggle = page.getByRole('button', { name: 'How to read this audiogram' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const guide = page.getByRole('region', { name: 'How to read this audiogram' })
  await expect(guide).toBeVisible()
  await expect(guide).toContainText('500, 1000 and 2000 Hz')

  const results = await runAxe(page)
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    blocking.map((v) => `${v.impact}: ${v.id} (${v.help}) → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, 'page must not scroll horizontally').toBeLessThanOrEqual(0)

  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(guide).toBeHidden()
})
