import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const dataDir = ".e2e-data";

/**
 * Tests E2E de l'interface : l'app est construite puis servie en production, sur une base PGlite
 * remplie par `pnpm seed --reset` (données fictives et reproductibles).
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["json", { outputFile: "test-results/playwright.json" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm seed --reset && next build && next start -p ${PORT}`,
    url: `http://localhost:${PORT}/dashboard`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    env: {
      QA_HUB_DATA_DIR: dataDir,
      QA_HUB_INGEST_SECRET_DEMO: "e2e-secret",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
