import { defineConfig } from '@playwright/test';

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) throw new Error('Set E2E_DATABASE_URL to a dedicated *_test or *_e2e PostgreSQL database.');

const databaseName = new URL(databaseUrl).pathname.slice(1);
if (!/(?:_test|_e2e)$/i.test(databaseName)) {
  throw new Error('E2E_DATABASE_URL database name must end in _test or _e2e; refusing to run against other data.');
}

process.env.DATABASE_URL = databaseUrl;
process.env.E2E_RUN_ID ||= `e2e-${Date.now()}-${process.pid}`;

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:8790';
const frontendOrigin = new URL(baseURL).origin;
const frontendPort = new URL(baseURL).port || '80';
const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';
const apiPort = new URL(apiBaseURL).port || '4000';
process.env.E2E_API_BASE_URL = apiBaseURL;
if (!['localhost', '127.0.0.1', '::1'].includes(new URL(baseURL).hostname)) {
  throw new Error('E2E_BASE_URL must use localhost or a loopback address.');
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.js',
  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    video: 'on-first-retry'
  },
  webServer: [
    {
      command: 'node ../server.js',
      env: { HOST: new URL(baseURL).hostname.replace(/^\[|\]$/g, ''), PORT: frontendPort },
      url: `${baseURL}/index.html`,
      reuseExistingServer: false,
      timeout: 10_000
    },
    {
      command: 'node src/server.js',
      cwd: process.cwd(),
      url: `${apiBaseURL}/health`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        NODE_ENV: 'test',
        SESSION_SECRET: 'e2e-only-session-secret-at-least-32-characters',
        HOST: '127.0.0.1',
        PORT: apiPort,
        FRONTEND_ORIGINS: frontendOrigin,
        GLOBAL_RATE_LIMIT_PER_MINUTE: '2000',
        AUTH_RATE_LIMIT_PER_MINUTE: '2000'
      }
    }
  ]
});
