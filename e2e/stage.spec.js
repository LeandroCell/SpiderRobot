import { expect, showLive, test } from './robot-test.js';

const canvas = (page) => page.getByRole('application', { name: /3D-Roboter/ });
const picture = (page) => canvas(page).screenshot();

/** Der Roboter meldet immer die Winkel, die zuletzt in state.angles stehen. */
async function fakeStatus(page, state) {
  await page.route('**/api/status', (route) => route.fulfill({ json: {
    firmwareVersion: '0.1.0', currentCommand: 'wave', currentMotion: '', angles: state.angles,
  } }));
}

async function openStage(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Stellungen ohne Zwischenbilder
  await page.goto('/');
  await expect(canvas(page)).toHaveAttribute('data-ready', '');
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  await showLive(page);
}

test('shows the pose the connected robot reports and follows it', async ({ page }) => {
  const state = { angles: Array(8).fill(90) };
  await fakeStatus(page, state);
  await openStage(page);
  const rest = await picture(page);
  state.angles = [135, 45, 45, 135, 0, 180, 0, 180];
  await expect(page.locator('#angles')).toContainText('135°');
  await expect.poll(async () => (await picture(page)).equals(rest)).toBe(false);
  state.angles = Array(8).fill(90);
  await expect.poll(async () => (await picture(page)).equals(rest)).toBe(true);
});

test('every single servo changes the picture', async ({ page }) => {
  const state = { angles: Array(8).fill(90) };
  await fakeStatus(page, state);
  await openStage(page);
  await page.getByRole('button', { name: 'Oben' }).click();
  const rest = await picture(page);
  for (let servo = 0; servo < 8; servo++) {
    state.angles = Array(8).fill(90).with(servo, 130);
    await expect.poll(async () => (await picture(page)).equals(rest), `Servo ${servo}`).toBe(false);
    state.angles = Array(8).fill(90);
    await expect.poll(async () => (await picture(page)).equals(rest), `Servo ${servo}`).toBe(true);
  }
});

test('turns with mouse, keyboard and buttons', async ({ page }) => {
  await openStage(page);
  await page.mouse.move(0, 0);
  const start = await picture(page);
  const { x, y, width, height } = await canvas(page).boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 80, y + height / 2);
  await page.mouse.up();
  const dragged = await picture(page);
  expect(dragged.equals(start)).toBe(false);
  await canvas(page).focus();
  await page.keyboard.press('ArrowLeft');
  expect((await picture(page)).equals(dragged)).toBe(false);
  await page.getByRole('button', { name: 'Schräg' }).focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => document.activeElement.blur()); // der Fokusrahmen liegt mit im Bild
  await page.mouse.move(0, 0);
  await expect.poll(async () => (await picture(page)).equals(start)).toBe(true);
});

test('turns with a finger', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'nur mit Touchscreen');
  await openStage(page);
  const start = await picture(page);
  const { x, y, width, height } = await canvas(page).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, offset) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: offset === undefined ? [] : [{ x: x + width / 2 + offset, y: y + height / 2 }],
  });
  await touch('touchStart', 0);
  for (let offset = 20; offset <= 100; offset += 20) await touch('touchMove', offset);
  await touch('touchEnd');
  expect((await picture(page)).equals(start)).toBe(false);
});

test('without WebGL explains itself and shows the legs from above', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) {
      return type.startsWith('webgl') ? null : original.call(this, type, ...rest);
    };
  });
  await page.goto('/');
  await expect(page.getByText('braucht er WebGL')).toBeVisible();
  await expect(page.locator('#stage-leg-image svg')).toBeVisible();
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  await expect(page.locator('#angles tr')).toHaveCount(4);
});

test('works when the 3D files are missing on the robot', async ({ page }) => {
  await page.route('**/three.*.js', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await expect(page.locator('#stage-leg-image svg')).toBeVisible();
});
