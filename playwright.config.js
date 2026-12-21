import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  timeout: 15_000,
  use: { channel: 'chrome' },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'handy', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
});
