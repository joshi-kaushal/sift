import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3199', channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: 'npx vite preview apps/web --host 127.0.0.1 --port 3199 --strictPort',
    url: 'http://127.0.0.1:3199/',
    reuseExistingServer: false,
  },
})
