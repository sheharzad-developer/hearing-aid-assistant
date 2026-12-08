import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests: accessibility (axe), layout at four viewport widths, keyboard use and key user flows.
 * They run against the real app, so the FastAPI backend and the Vite dev server must both be running
 * (they are started automatically if not; an already-running server is reused).
 *
 *   npm run test:e2e                     # all browsers and viewports
 *   npx playwright test --project=chrome-1440
 */
const VIEWPORTS = [
  { name: '390', width: 390, height: 844, isMobile: true },
  { name: '768', width: 768, height: 1024, isMobile: false },
  { name: '1024', width: 1024, height: 768, isMobile: false },
  { name: '1440', width: 1440, height: 900, isMobile: false },
]

const ALL_BROWSERS = [
  // The locally installed Google Chrome, not Playwright's bundled Chromium.
  { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  // Playwright's WebKit build: Safari's engine, not the Safari app itself.
  { name: 'webkit', use: { ...devices['Desktop Safari'] } },
]

// Firefox is opt-in (E2E_BROWSERS=chrome,firefox,webkit): on the development Mac, Playwright's Firefox build
// exits at launch ("Could not find profile folder"), so it is not part of the default run.
const wanted = (process.env.E2E_BROWSERS ?? 'chrome,webkit').split(',').map((b) => b.trim())
const BROWSERS = ALL_BROWSERS.filter((b) => wanted.includes(b.name))

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  workers: 4,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: BROWSERS.flatMap((b) =>
    VIEWPORTS.map((v) => ({
      name: `${b.name}-${v.name}`,
      // Viewport-independent checks (they set their own sizes) run once per browser, in the widest project.
      testIgnore: v.name === '1440' ? undefined : '**/a11y-manual.e2e.ts',
      use: {
        ...b.use,
        viewport: { width: v.width, height: v.height },
        // Firefox does not support isMobile; the narrow viewport is what matters for the layout.
        ...(b.name === 'firefox' ? {} : { isMobile: v.isMobile, hasTouch: v.isMobile }),
      },
    })),
  ),
  webServer: [
    {
      command: 'cd .. && venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000',
      url: 'http://127.0.0.1:8000/api/health',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'npm run dev -- --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
})
