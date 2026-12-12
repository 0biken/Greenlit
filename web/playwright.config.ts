import path from 'node:path'
import { fileURLToPath } from 'node:url'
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
    // Run Vite's own entry with node rather than `npx vite`: on Windows the npx shim resolves a
    // broken .pnpm path when the repo path contains a space. cwd pins it to web/.
    command: 'node node_modules/vite/bin/vite.js --mode mock --port 5173 --strictPort',
    cwd: path.dirname(fileURLToPath(import.meta.url)),
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
