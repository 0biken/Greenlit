import { defineConfig, devices } from '@playwright/test'

// Local screenshot harness (`pnpm shots`). Not wired into CI. It starts the mock dev server
// (MSW fixtures, no backend) and writes PNGs to SHOTS_DIR (default `e2e-shots/`, git-ignored).
export default defineConfig({
  testDir: './e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173',
    ...devices['Desktop Chrome'],
    // Keep the MSW service worker active: it is what serves the sample data.
    serviceWorkers: 'allow',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npx vite --mode mock --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
