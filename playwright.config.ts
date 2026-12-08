import { defineConfig, devices } from '@playwright/test';

const port = 8099;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  expect: { timeout: 15_000 },
  use: { ...devices['Desktop Chrome'], baseURL: origin, trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run build && npm start',
    url: origin,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...process.env,
      TEST_MODE: 'true',
      STORE: 'memory',
      E2E_FAKE_GEMINI: 'true',
      PORT: String(port),
      SHERLOST_HOST: '127.0.0.1',
      SHERLOST_ORIGIN: origin,
    },
  },
});
