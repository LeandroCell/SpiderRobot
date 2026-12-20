import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${PORT}`, channel: 'chrome' },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'handy', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: { command: `node tools/dev-server.mjs --port ${PORT}`, port: PORT },
});
