import { defineConfig, devices } from '@playwright/test';

// AC-25, local only: real Keycloak (docker compose) + backend (`local` profile) + Next.
// Agents: FULLSTACK_APP_URL=http://localhost:3001 (Next on :3001, backend on :8081); see e2e/fullstack/helpers.ts.
// Nothing is started here — see README "Frontend" → "Full-stack e2e" for the prerequisites.
export default defineConfig({
  testDir: './e2e/fullstack',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 90_000,
  use: {
    baseURL: process.env.FULLSTACK_APP_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
