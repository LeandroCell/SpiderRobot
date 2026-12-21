import { expect, openNewMotion, scenePicture, showLive, test } from './robot-test.js';

const button = (page, name) => page.getByRole('button', { name });
const playing = (page) => page.locator('#strip [data-playing]');
const selected = (page) => page.getByRole('option', { selected: true });

/** Drei Posen von je durationMs, in denen das linke Vorderbein 10, 20 und 30 Grad steht. */
async function makeMotion(page, durationMs) {
  await openNewMotion(page);
  for (const [i, angle] of [10, 20, 30].entries()) {
    if (i > 0) await button(page, 'Pose hinzufügen').click();
    await page.getByLabel('Dauer').fill(String(durationMs));
    await page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' }).fill(String(angle));
  }
  await page.getByRole('option').first().click();
}

/** Schreibt jede laufende Pose mit. Einzelnes Nachsehen würde kurze Posen verpassen. */
async function recordPlaying(page) {
  await page.evaluate(() => {
    window.played = [];
    new MutationObserver((changes) => {
      for (const { target } of changes) if (target.dataset.playing === '') window.played.push(target.textContent[0]);
    }).observe(document.querySelector('#strip'), { subtree: true, attributeFilter: ['data-playing'] });
  });
  return () => page.evaluate(() => window.played.filter((pose, i, all) => pose !== all[i - 1]).join(''));
}

test('strip and robot run together and stay on the last pose', async ({ page }) => {
  await makeMotion(page, 400);
  const canvas = page.getByRole('application');
  await expect(canvas).toHaveAttribute('data-ready', '');
  const before = await canvas.screenshot();
  const played = await recordPlaying(page);
  await button(page, 'Vorschau abspielen').click();
  await expect.poll(played).toBe('123');
  expect((await canvas.screenshot()).equals(before)).toBe(false);
  await expect(playing(page)).toHaveCount(0);
  await expect(selected(page)).toContainText('3');
  await expect(button(page, 'Vorschau abspielen')).toBeVisible();
});

test('pausing selects the pose that is on screen', async ({ page }) => {
  await makeMotion(page, 1500);
  await button(page, 'Vorschau abspielen').click();
  await expect(playing(page)).toContainText('2');
  await button(page, 'Vorschau anhalten').click();
  await expect(playing(page)).toHaveCount(0);
  await expect(selected(page)).toContainText('2');
  await expect(page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' })).toHaveValue('20');
});

test('an endless motion starts over until stop is pressed', async ({ page }) => {
  await makeMotion(page, 200);
  await page.getByLabel('bis zum Stopp').check();
  await expect(page.getByLabel('Durchläufe')).toBeDisabled();
  const played = await recordPlaying(page);
  await button(page, 'Vorschau abspielen').click();
  await expect.poll(played).toContain('123123');
  await button(page, 'Stopp').click();
  await expect(playing(page)).toHaveCount(0);
  await button(page, 'Rückgängig').click();
  await expect(page.getByLabel('bis zum Stopp')).not.toBeChecked();
});

test('repeats as often as set', async ({ page }) => {
  await makeMotion(page, 200);
  await page.getByLabel('Durchläufe').fill('2');
  const played = await recordPlaying(page);
  await button(page, 'Vorschau abspielen').click();
  await expect(button(page, 'Vorschau abspielen')).toBeVisible();
  expect(await played()).toBe('123123');
  await page.getByLabel('Durchläufe').fill('101');
  await page.getByLabel('Durchläufe').blur();
  await expect(page.getByLabel('Durchläufe')).toHaveValue('2');
});

test('editing or looking at the live robot ends the preview', async ({ page }) => {
  await makeMotion(page, 1000);
  await button(page, 'Vorschau abspielen').click();
  await expect(playing(page)).toHaveCount(1);
  await page.getByRole('spinbutton', { name: 'Vorn rechts, Knie' }).fill('100');
  await expect(playing(page)).toHaveCount(0);
  await button(page, 'Vorschau abspielen').click();
  await expect(playing(page)).toHaveCount(1);
  await showLive(page);
  await expect(button(page, 'Entwurf')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Entwurf').click();
  await expect(playing(page)).toHaveCount(0);
});

test('with reduced motion nothing starts by itself and poses change without gliding', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await makeMotion(page, 3000);
  await page.waitForTimeout(300);
  await expect(playing(page)).toHaveCount(0);
  const canvas = page.getByRole('application');
  await expect(canvas).toHaveAttribute('data-ready', '');
  await page.getByRole('option').nth(2).click();
  await page.waitForTimeout(100);
  const first = await scenePicture(page);
  await page.waitForTimeout(300);
  expect((await scenePicture(page)).equals(first)).toBe(true);
  await button(page, 'Vorschau abspielen').click();
  await expect(playing(page)).toContainText('1');
});
