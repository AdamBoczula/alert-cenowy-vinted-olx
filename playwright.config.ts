import { defineConfig, devices } from '@playwright/test';

const API_PORT = 3100;
const API_BASE_URL =
  process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${API_PORT}`;
const WEB_PORT = 4173;
const WEB_BASE_URL =
  process.env.PLAYWRIGHT_WEB_BASE_URL || `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: API_BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `PORT=${API_PORT} node apps/api/dist/main.js`,
      url: `${API_BASE_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        ...process.env,
        PORT: String(API_PORT),
        JWT_ACCESS_SECRET:
          process.env.JWT_ACCESS_SECRET ??
          'test-only-e2e-access-secret-do-not-use-in-prod-32chars',
        JWT_REFRESH_SECRET:
          process.env.JWT_REFRESH_SECRET ??
          'test-only-e2e-refresh-secret-do-not-use-in-prod-32chars',
        AUTH_COOKIE_SECURE: process.env.AUTH_COOKIE_SECURE ?? 'false',
        CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
        SWAGGER_ENABLED: process.env.SWAGGER_ENABLED ?? 'true',
      },
    },
    {
      command: `npm --workspace=@alert-cenowy/web run preview -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        ...process.env,
        VITE_API_PROXY_TARGET: API_BASE_URL,
      },
    },
  ],
});
