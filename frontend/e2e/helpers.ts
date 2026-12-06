import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

export const PAGES = [
  { path: '/', heading: 'Your hearing data, clearly understood.' },
  { path: '/audiogram', heading: 'Pure Tone Audiogram' },
  { path: '/speech-discrimination', heading: 'Speech Discrimination Analysis' },
  { path: '/dataset', heading: 'Explore the dataset' },
  { path: '/model', heading: 'How the model was built' },
  { path: '/hearing-aids', heading: 'Hearing aids' },
  { path: '/about', heading: 'About Hearing Assistant' },
] as const

/** Open a page and wait until its data has loaded (no loading indicators left). */
export async function openPage(page: Page, path: string, heading: string) {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /^API connected$/ })
      .first(),
  ).toBeAttached()
  await expect(page.locator('[aria-busy="true"], [data-loading]')).toHaveCount(0)
  await expect(page.getByText(/^Loading/)).toHaveCount(0, { timeout: 15_000 })
}

export async function runAxe(page: Page) {
  return new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
}
