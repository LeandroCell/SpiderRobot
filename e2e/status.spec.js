import { expect, test } from '@playwright/test';

test('shows the status of the simulated robot', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'SpiderRobot' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Verbunden');
  await expect(page.getByText('0.1.0')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(9);
  expect(errors).toEqual([]);
});

test('reports a lost connection and recovers on its own', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Verbunden');
  await page.route('**/api/status', (route) => route.abort());
  await expect(page.getByRole('status')).toContainText('Keine Verbindung');
  await page.unroute('**/api/status');
  await expect(page.getByRole('status')).toHaveText('Verbunden');
});

test('fits the narrowest phone at double text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect(page.getByRole('status')).toHaveText('Verbunden');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
