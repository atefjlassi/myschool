import { defineConfig, devices } from '@playwright/test';

const STUB_PORT = 4010;
// Not 3000, so a running `npm run dev` (talking to the real backend) is never reused by mistake.
const APP_PORT = 3100;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e/stub-backend.mjs',
      url: `http://localhost:${STUB_PORT}/health`,
      env: { STUB_BACKEND_PORT: String(STUB_PORT) },
      reuseExistingServer: false,
    },
    {
      // CI builds in a previous step; locally build here so the smoke test runs the current code.
      // Expected warning: `next start` with `output: 'standalone'` — it still serves .next correctly,
      // which is enough for the smoke test (the standalone server is exercised at deployment).
      command: isCI
        ? `npx next start -p ${APP_PORT}`
        : `npx next build && npx next start -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}`,
      env: { BACKEND_URL: `http://localhost:${STUB_PORT}` },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
