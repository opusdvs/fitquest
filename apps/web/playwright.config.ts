import { chromium, defineConfig } from '@playwright/test'

const baseURL = process.env.FITQUEST_E2E_BASE_URL
if (!baseURL) {
  throw new Error('Для запуска изолированного стека используйте scripts/test-e2e.sh')
}

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  outputDir: process.env.FITQUEST_E2E_OUTPUT,
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { chromiumSandbox: true, executablePath: chromium.executablePath() },
    viewport: { width: 1440, height: 900 },
  },
})
