import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Auf anderen Rechnern per PLAYWRIGHT_CHROME_PATH überschreibbar. */
const chromePath = process.env['PLAYWRIGHT_CHROME_PATH'] ?? '/usr/bin/google-chrome';

// Chromium mit iPhone-13-Viewport, Touch und Safari-UserAgent. WebKit selbst ist hier nicht verfügbar.

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'iphone-chromium',
      use: {
        ...devices['iPhone 13'],
        defaultBrowserType: 'chromium',
        launchOptions: { executablePath: chromePath, args: ['--no-sandbox'] },
      },
    },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
