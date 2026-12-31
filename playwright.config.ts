import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;

// booth.test stands in for a booth address: the QR code needs one that is not localhost.
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1920, height: 1080 },
    trace: 'retain-on-failure',
    launchOptions: { args: ['--host-resolver-rules=MAP booth.test 127.0.0.1'] },
  },
  webServer: {
    command: 'npm run build && node src/server/index.ts',
    url: `http://localhost:${PORT}`,
    env: {
      STAFF_PIN: 'e2e-only-pin',
      DATABASE_PATH: ':memory:',
      CONNECTIONS_PER_IP: '0',
      ROOMS_PER_IP: '0',
      FAILED_JOINS_PER_IP: '0',
      PORT: String(PORT),
      PUBLIC_URL: `http://booth.test:${PORT}`,
    },
  },
});
