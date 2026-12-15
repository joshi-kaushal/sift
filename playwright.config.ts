import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3199', channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: 'node apps/api/dist/server.js',
    env: { PORT: '3199' },
    url: 'http://127.0.0.1:3199/api/health',
    reuseExistingServer: false,
  },
})
