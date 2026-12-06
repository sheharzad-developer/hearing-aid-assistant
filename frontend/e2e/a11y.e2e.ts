import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openPage, PAGES, runAxe } from './helpers'

// Every page at every viewport in every browser: no serious or critical axe violations, and no
// horizontal page overflow. Moderate/minor findings are written to test-results/axe/ for review.
for (const { path, heading } of PAGES) {
  test(`axe + layout: ${path}`, async ({ page }, info) => {
    await openPage(page, path, heading)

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
