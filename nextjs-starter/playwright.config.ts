import { defineConfig, devices } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '3002';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `pnpm exec next start -p ${port}`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    ...(process.env.E2E_REAL_API === 'true'
      ? [
          {
            command: 'node dist/main.js',
            cwd: '../nestjs-starter',
            url: new URL('/health/ready', process.env.NEXT_PUBLIC_API_URL!).toString(),
            reuseExistingServer: false,
            timeout: 60_000,
            env: {
              NODE_ENV: 'test',
              APP_MODE: 'api',
              CORS_ORIGINS: baseURL,
              PORT: new URL(process.env.NEXT_PUBLIC_API_URL!).port,
            },
          },
        ]
      : []),
  ],
});
