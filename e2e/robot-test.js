import { test as base } from '@playwright/test';
import { createDevServer } from '../tools/dev-server.mjs';
import { createFakeRobot, FAKE_PASSWORD } from '../tools/fake-robot.mjs';

export { expect } from '@playwright/test';

/** Jeder Test bekommt einen eigenen simulierten Roboter. */
export const test = base.extend({
  fakeRobot: async ({}, use) => use(createFakeRobot()),
  baseURL: async ({ fakeRobot }, use) => {
    const server = createDevServer({ fakeRobot });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await use(`http://127.0.0.1:${server.address().port}`);
    server.closeAllConnections();
    server.close();
  },
});

export const openRobotPanel = (page) => page.getByRole('button', { name: 'Roboter', exact: true }).click();

/** Der Bereich „Roboter“ muss offen sein. */
export async function login(page, password = FAKE_PASSWORD) {
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}

/** Zeigt den verbundenen Roboter statt der bearbeiteten Bewegung. */
export async function showLive(page) {
  await page.getByRole('button', { name: /^Roboter live/ }).click();
}

/** Öffnet den Editor mit einer neuen, leeren Bewegung. */
export async function openNewMotion(page) {
  await page.goto('/');
  await page.locator('#new-motion').click();
  await page.getByRole('heading', { name: 'Pose 1 von 1' }).waitFor();
}
