import { expect, login, openRobotPanel, showLive, test } from './robot-test.js';

test('shows the status of the simulated robot', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'SpiderRobot' })).toBeVisible();
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  await showLive(page);
  await openRobotPanel(page);
  await expect(page.getByText('0.1.0')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(5);
  expect(errors).toEqual([]);
});

test('reports a lost connection and recovers on its own', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  await page.route('**/api/status', (route) => route.abort());
  await expect(page.locator('#connection')).toContainText('Keine Verbindung');
  await page.unroute('**/api/status');
  await expect(page.locator('#connection')).toHaveText('Verbunden');
});

test('fits the narrowest phone at double text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await openRobotPanel(page);
  await login(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

const movingStatus = {
  firmwareVersion: '0.1.0', freeHeapBytes: 1, angles: [10, 20, 30, 40, 50, 60, 70, null],
  currentCommand: 'wave', currentFace: 'wave', networkConnected: false, apIP: '192.168.4.1',
};

test('shows the movement and the angle of every servo', async ({ page }) => {
  await page.route('**/api/status', (route) => route.fulfill({ json: movingStatus }));
  await page.goto('/');
  await showLive(page);
  await expect(page.locator('#current-command')).toHaveText('Winken');
  await expect(page.locator('#angles tr')).toHaveText([
    'Vorn links30°70°', 'Vorn rechts10°60°', 'Hinten links40°–', 'Hinten rechts20°50°',
  ]);
});

test('follows a quick movement closely', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/status', (route) => route.fulfill({ json: { ...movingStatus, angles: Array(8).fill(++requests % 181) } }));
  await page.goto('/');
  await showLive(page);
  await expect(page.locator('#current-command')).toHaveText('Winken');
  const before = requests;
  await page.waitForTimeout(1500);
  expect(requests - before).toBeGreaterThanOrEqual(4);
});

test('names a stored motion while it plays', async ({ page }) => {
  await page.route('**/api/status', (route) => route.fulfill({ json: { ...movingStatus, currentCommand: '', currentMotion: 'winken-2' } }));
  await page.goto('/');
  await showLive(page);
  await expect(page.locator('#current-command')).toHaveText('winken-2');
});

test('does not show old values as current after the connection is lost', async ({ page }) => {
  await page.route('**/api/status', (route) => route.fulfill({ json: movingStatus }));
  await page.goto('/');
  await showLive(page);
  await expect(page.locator('#current-command')).toHaveText('Winken');
  await page.unroute('**/api/status');
  await page.route('**/api/status', (route) => route.abort());
  await expect(page.locator('#current-command')).toHaveText('–');
  await expect(page.locator('#angles td')).toHaveText(Array(8).fill('–'));
});

test('points to the firmware when the answer does not fit', async ({ page }) => {
  await page.route('**/api/status', (route) => route.fulfill({ json: { currentCommand: '' } }));
  await page.goto('/');
  await expect(page.locator('#connection')).toContainText('Firmware');
});
