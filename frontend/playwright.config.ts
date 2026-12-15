import { defineConfig, devices } from '@playwright/test';

// Stub-based e2e (CI): e2e/stub/server.mjs plays Keycloak (OIDC) and the Spring API (F-002 §8.7).
// The full stack (real Keycloak + backend) is playwright.fullstack.config.ts, local only.
const STUB_PORT = 4010;
// Not 3000, so a running `npm run dev` (talking to the real backend) is never reused by mistake.
const APP_PORT = 3100;
const APP_URL = `http://localhost:${APP_PORT}`;
// E2E-only values, shared by the stub and Next. Never used outside this test setup.
const CLIENT_SECRET = 'e2e-only-client-secret';
const SESSION_SECRET = Buffer.from('e2e-only-session-key-0123456789!').toString('base64url');
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  testIgnore: 'fullstack/**',
  // The stub keeps state (users' active tenant, revoked tokens): run specs one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e/stub/server.mjs',
      url: `http://localhost:${STUB_PORT}/health`,
      env: {
        STUB_PORT: String(STUB_PORT),
        STUB_APP_URL: APP_URL,
        STUB_CLIENT_SECRET: CLIENT_SECRET,
      },
      reuseExistingServer: false,
    },
    {
      // CI builds in a previous step; locally build here so the tests run the current code.
      // Expected warning: `next start` with `output: 'standalone'` — it still serves .next.
      command: isCI
        ? `npx next start -p ${APP_PORT}`
        : `npx next build && npx next start -p ${APP_PORT}`,
      url: `${APP_URL}/fr/forbidden`,
      env: {
        APP_URL,
        BACKEND_URL: `http://localhost:${STUB_PORT}`,
        KEYCLOAK_ISSUER: `http://localhost:${STUB_PORT}/realms/myschool`,
        KEYCLOAK_CLIENT_ID: 'myschool-web',
        KEYCLOAK_CLIENT_SECRET: CLIENT_SECRET,
        SESSION_SECRET,
        // The specs open many invitation pages from one IP: lift the BFF per-IP limits (F-004).
        INVITATION_PREVIEW_RATE_LIMIT: '1000',
        INVITATION_ACCOUNT_RATE_LIMIT: '1000',
      },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
