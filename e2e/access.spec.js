import { readFileSync } from 'node:fs';
import { FAKE_PASSWORD } from '../tools/fake-robot.mjs';
import { expect, login, openRobotPanel, showLive, test } from './robot-test.js';

const wifi = (page) => page.getByRole('region', { name: 'Heimnetz' });

test('needs the password for settings and keeps the login after a reload', async ({ page }) => {
  await page.goto('/');
  await openRobotPanel(page);
  await expect(wifi(page)).toBeHidden();
  await login(page, 'falsch');
  await expect(page.getByRole('alert')).toHaveText('Passwort ist falsch');
  await expect(page.getByLabel('Passwort', { exact: true })).toBeFocused();
  await login(page);
  await expect(wifi(page)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('');
  await page.reload();
  await openRobotPanel(page);
  await expect(wifi(page)).toBeVisible();
});

test('stays logged in in a new tab until logging out', async ({ page, context }) => {
  await page.goto('/');
  await openRobotPanel(page);
  await login(page);
  await expect(wifi(page)).toBeVisible();
  const second = await context.newPage();
  await second.goto('/');
  await openRobotPanel(second);
  await expect(wifi(second)).toBeVisible();
  await second.getByRole('button', { name: 'Abmelden' }).click();
  await expect(second.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await expect(second.getByRole('button', { name: 'Abmelden' })).toBeHidden();
  await page.reload();
  await openRobotPanel(page);
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();
});

test('asks for the password again when the login has expired', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('robotToken', 'expired'));
  await page.goto('/');
  await openRobotPanel(page);
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await expect(wifi(page)).toBeHidden();
});

test('stops the robot without a login', async ({ page, request, baseURL }) => {
  const { token } = await (await request.post(`${baseURL}/api/session`, { data: { password: FAKE_PASSWORD } })).json();
  await request.post(`${baseURL}/api/command`, { data: { command: 'wave' }, headers: { authorization: `Bearer ${token}` } });
  await page.goto('/');
  await showLive(page);
  await expect(page.locator('#current-command')).toHaveText('Winken');
  await page.getByRole('button', { name: 'Stopp' }).click();
  await expect(page.locator('#current-command')).toHaveText('keine');
  await expect(page.getByRole('alert')).toHaveText('Angehalten');
});

test('says so when stop did not reach the robot', async ({ page }) => {
  await page.route('**/api/stop', (route) => route.abort());
  await page.goto('/');
  await openRobotPanel(page);
  await page.getByRole('button', { name: 'Stopp' }).click();
  await expect(page.getByRole('alert')).toContainText('Stopp kam nicht an');
});

test('connects to the home network, then forgets it', async ({ page }) => {
  await page.goto('/');
  await openRobotPanel(page);
  await login(page);
  await expect(wifi(page)).toContainText('Noch kein Heimnetz');
  await expect(page.locator('#wifi-networks option')).toHaveCount(2);
  await page.getByLabel('Name des WLANs').fill('Heimnetz');
  await page.getByLabel('WLAN-Passwort').fill('richtiges-passwort');
  await page.getByRole('button', { name: 'Verbinden' }).click();
  await expect(wifi(page)).toContainText('Verbunden mit Heimnetz. Adresse: spider-robot.local');
  await expect(page.getByLabel('WLAN-Passwort')).toHaveValue('');
  await page.getByRole('button', { name: 'Heimnetz löschen' }).click();
  await expect(wifi(page)).toContainText('Heimnetz gelöscht');
});

test('explains why the home network did not work', async ({ page }) => {
  await page.goto('/');
  await openRobotPanel(page);
  await login(page);
  await page.getByLabel('Name des WLANs').fill('Heimnetz');
  await page.getByLabel('WLAN-Passwort').fill('falsches-passwort');
  await page.getByRole('button', { name: 'Verbinden' }).click();
  await expect(wifi(page)).toContainText('Das Passwort stimmt nicht');
});

test('works with the keyboard alone', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Roboter', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Stopp' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.type(FAKE_PASSWORD);
  await page.keyboard.press('Enter');
  await expect(wifi(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(wifi(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Roboter', exact: true })).toBeFocused();
});

test('the Sesame page asks for the password, but not for stop', async ({ page }) => {
  const source = readFileSync('firmware/spider-robot/captive-portal.h', 'utf8');
  const html = /R"rawliteral\(([\s\S]*?)\)rawliteral"/.exec(source)[1];
  const commands = [];
  await page.route('**/classic', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.route('**/cmd?*', (route) => {
    const { search } = new URL(route.request().url());
    const isAllowed = search === '?stop=1' || /^Bearer [0-9a-f]{32}$/.test(route.request().headers().authorization);
    if (isAllowed) commands.push(search);
    return route.fulfill({ status: isAllowed ? 200 : 401, body: 'OK' });
  });
  await page.goto('/classic');
  await page.evaluate(() => move('forward'));
  await expect(page.locator('#loginPanel')).toBeVisible();
  await page.getByRole('button', { name: /stop/i }).first().click();
  await page.locator('#loginPassword').fill(FAKE_PASSWORD);
  await page.locator('#loginPanel button').click();
  await expect(page.locator('#loginPanel')).toBeHidden();
  await page.evaluate(() => move('forward'));
  await expect.poll(() => commands).toEqual(['?stop=1', '?go=forward']);
});
