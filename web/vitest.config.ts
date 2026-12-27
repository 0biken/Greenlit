import { defineConfig } from 'vitest/config'

// Unit tests of the logic behind the screens (`pnpm test`). Whole pages are checked in a real
// browser instead: see e2e/ and playwright.config.ts.
export default defineConfig({
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], restoreMocks: true },
})
