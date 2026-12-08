import { expect, test, type Page } from '@playwright/test'
import { openPage, PAGES } from './helpers'

// Automatable parts of the "manual" accessibility checklist. The tests set their own viewport, so
// playwright.config.ts runs this file only in the 1440 projects (once per browser).

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const { path, heading } of PAGES) {
  test(`reflow at 320 CSS px (WCAG 1.4.10, = 400% zoom): ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await openPage(page, path, heading)
    expect(await overflowX(page), 'no horizontal page scrolling at 320px').toBeLessThanOrEqual(0)
  })

  test(`text spacing override (WCAG 1.4.12) does not break layout: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openPage(page, path, heading)
    await page.addStyleTag({
      content:
        '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
    })
    expect(await overflowX(page)).toBeLessThanOrEqual(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test(`heading structure for screen-reader navigation: ${path}`, async ({ page }) => {
    await openPage(page, path, heading)
    const levels = await page
      .locator('main :is(h1,h2,h3,h4,h5,h6)')
      .evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0).map((e) => Number(e.tagName[1])))
    expect(
      levels.filter((l) => l === 1),
      'exactly one h1',
    ).toHaveLength(1)
    expect(levels[0], 'h1 comes first').toBe(1)
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i] - levels[i - 1], `no skipped level at heading ${i} (${levels.join(',')})`).toBeLessThanOrEqual(1)
    }
  })
}

/** WCAG relative-luminance contrast ratio between two CSS colours, computed in the page. */
async function chartTextContrast(page: Page) {
  return page.evaluate(() => {
    const parse = (c: string) => {
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }
    const white = [255, 255, 255]
    return [...document.querySelectorAll('svg text')]
      .filter((t) => t.textContent?.trim() && t.getClientRects().length > 0)
      .map((t) => {
        const fill = getComputedStyle(t).fill
        return { text: t.textContent!.trim(), fill, ratio: Math.round(ratio(parse(fill), white) * 100) / 100 }
      })
  })
}

test('chart text meets 4.5:1 contrast (axe does not check SVG text)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const pages: [string, string][] = [
    ['/', 'Your hearing data, clearly understood.'],
    ['/audiogram?row=69', 'Pure Tone Audiogram'],
  ]
  for (const [path, heading] of pages) {
    await openPage(page, path, heading)
    await page.waitForSelector('svg text')
    const texts = await chartTextContrast(page)
    expect(texts.length, `chart text found on ${path}`).toBeGreaterThan(0)
    const failing = texts.filter((t) => t.ratio < 4.5)
    expect(failing, `low-contrast chart text on ${path}`).toEqual([])
  }
})
