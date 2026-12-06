import axe from 'axe-core'

/**
 * axe-core in jsdom. Colour contrast is disabled because jsdom does no layout or CSS cascade; contrast is
 * checked in real browsers by the Playwright suite (e2e/a11y.e2e.ts). `region` is disabled because pages are
 * rendered here without the app shell's landmarks.
 */
export async function axeViolations(container: Element): Promise<string[]> {
  const result = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  })
  return result.violations.map((v) => `${v.impact}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}
