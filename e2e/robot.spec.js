import { expect, login, openNewMotion, openRobotPanel, showLive, test } from './robot-test.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const alert = (page) => page.getByRole('alert');
const movement = (page) => page.locator('#current-command');
const robotList = (page) => page.getByRole('list', { name: 'Auf dem Roboter' }).getByRole('listitem');
const angles = (page) => page.locator('#angles');

async function logIn(page) {
  await openRobotPanel(page);
  await login(page);
  await expect(page.getByRole('region', { name: 'Heimnetz' })).toBeVisible();
  await page.keyboard.press('Escape');
}

/** Eine geöffnete, angemeldete Seite mit der Bewegung „Hopser“, die endlos läuft. */
async function openHopser(page) {
  await openNewMotion(page);
  await logIn(page);
  await page.getByLabel('Name der Bewegung').fill('Hopser');
  await page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' }).fill('33');
  await page.getByLabel('bis zum Stopp').check();
}

test('logs in, uploads, plays, shows the robot live and stops', async ({ page, fakeRobot }) => {
  await openNewMotion(page);
  await page.getByLabel('Name der Bewegung').fill('Hopser');
  await page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' }).fill('33');
  await page.getByLabel('bis zum Stopp').check();
  await button(page, 'Auf Roboter abspielen').click();
  await expect(alert(page)).toContainText('angemeldet');
  await login(page);
  await expect(movement(page)).toHaveText('Hopser');
  await expect(angles(page)).toContainText('Vorn links33°0°');
  await expect(button(page, 'Entwurf')).toHaveAttribute('aria-pressed', 'false');
  expect(fakeRobot.motions.size).toBe(1);
  await button(page, 'Stopp').click();
  await expect(movement(page)).toHaveText('keine');
  await expect(alert(page)).toHaveText('Angehalten');
});

test('closing the login gives up the waiting action', async ({ page, fakeRobot }) => {
  await openNewMotion(page);
  await button(page, 'Auf Roboter abspielen').click();
  await page.keyboard.press('Escape');
  await expect(alert(page)).toHaveText('');
  await logIn(page);
  await page.waitForTimeout(300);
  expect(fakeRobot.motions.size).toBe(0);
});

test('plays a Sesame template directly', async ({ page, fakeRobot }) => {
  await page.goto('/');
  await logIn(page);
  await button(page, 'Auf Roboter abspielen').click();
  await expect(movement(page)).toHaveText('Winken');
  expect(fakeRobot.motions.size).toBe(0);
});

test('plays, opens and deletes what is stored on the robot', async ({ page, context }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveText(['Hopser']);
  await expect(alert(page)).toHaveText('Auf den Roboter geladen');
  await button(page, 'Hopser auf dem Roboter abspielen').click();
  await expect(movement(page)).toHaveText('Hopser');

  await button(page, 'Hopser löschen').click();
  await robotList(page).getByRole('button', { name: 'Hopser', exact: true }).click();
  await expect(page.getByLabel('Name der Bewegung')).toHaveValue('Hopser');
  await expect(page.getByLabel('Name der Bewegung')).toBeEnabled();
  await expect(page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' })).toHaveValue('33');

  await button(page, 'Hopser vom Roboter löschen').click();
  await expect(robotList(page)).toHaveCount(0);
  await page.locator('#notice').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(robotList(page)).toHaveText(['Hopser']);
  await expect(page.getByText('Noch keine eigene Bewegung.')).toBeHidden();
});

test('asks before replacing a version from another device', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  const [id] = fakeRobot.motions.keys();
  const other = { ...JSON.parse(fakeRobot.motions.get(id)), repeat: 7 };
  fakeRobot.motions.set(id, Buffer.from(JSON.stringify(other)));

  await page.getByLabel('Dauer').fill('600');
  await button(page, 'Auf Roboter laden').click();
  await expect(alert(page)).toHaveText('Auf dem Roboter liegt eine andere Fassung von „Hopser“.');
  expect(JSON.parse(fakeRobot.motions.get(id)).repeat).toBe(7);
  await button(page, 'Als Kopie laden').click();
  await expect(robotList(page)).toHaveText(['Hopser', 'Hopser 2']);
  expect(JSON.parse(fakeRobot.motions.get(id)).repeat).toBe(7);

  await page.getByRole('list', { name: 'Eigene Bewegungen' }).getByRole('button', { name: 'Hopser', exact: true }).click();
  await button(page, 'Auf Roboter laden').click();
  await button(page, 'Ersetzen').click();
  await expect.poll(() => JSON.parse(fakeRobot.motions.get(id)).poses[0].durationMs).toBe(600);
});

test('shows a damaged file and deletes it only after a warning', async ({ page, fakeRobot }) => {
  fakeRobot.motions.set('alt', Buffer.from('{"version"'));
  await page.goto('/');
  await logIn(page);
  await expect(robotList(page)).toHaveText(['alt (beschädigt)']);
  await expect(button(page, 'alt auf dem Roboter abspielen')).toHaveCount(0);
  await button(page, 'alt vom Roboter löschen').click();
  expect(fakeRobot.motions.size).toBe(1);
  await button(page, 'Endgültig löschen').click();
  await expect(robotList(page)).toHaveCount(0);
});

test('says clearly that the connection broke while the robot moves', async ({ page }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter abspielen').click();
  await expect(movement(page)).toHaveText('Hopser');
  await page.route('**/api/**', (route) => route.abort());
  await expect(page.locator('#connection')).toHaveText('Keine Verbindung zum Roboter, neuer Versuch läuft. „Hopser“ läuft dort vielleicht weiter.');
  await expect(page.getByText('letzte bekannte Stellung')).toBeVisible();
  await button(page, 'Entwurf').click();
  await button(page, 'Auf Roboter abspielen').click();
  await expect(alert(page)).toContainText('Keine Verbindung zum Roboter');
  await page.unroute('**/api/**');
  await expect(page.locator('#connection')).toHaveText('Verbunden');
  await showLive(page);
  await expect(movement(page)).toHaveText('Hopser');
});

test('asks for the password again and goes on when the login has expired', async ({ page }) => {
  await openHopser(page);
  await page.evaluate(() => localStorage.setItem('robotToken', 'abgelaufen'));
  await button(page, 'Auf Roboter abspielen').click();
  await expect(page.getByLabel('Passwort', { exact: true })).toBeFocused();
  await login(page);
  await expect(movement(page)).toHaveText('Hopser');
});

test('stop during the upload prevents the start', async ({ page, fakeRobot }) => {
  await openHopser(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const started = [];
  page.on('request', (request) => request.url().endsWith('/api/playback') && started.push(request.url()));
  await page.route('**/api/motions/*', async (route) => {
    if (route.request().method() === 'PUT') await held;
    await route.continue();
  });
  const uploading = page.waitForRequest((request) => request.method() === 'PUT');
  await button(page, 'Auf Roboter abspielen').click();
  await uploading;
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
  release();
  await expect(robotList(page)).toHaveCount(1);
  expect(fakeRobot.motions.size).toBe(1);
  expect(started).toEqual([]);
});

test('stops again when stop overtook the start', async ({ page }) => {
  await openHopser(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/playback', async (route) => {
    await held;
    await route.continue();
  });
  const starting = page.waitForRequest('**/api/playback');
  await button(page, 'Auf Roboter abspielen').click();
  await starting;
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
  const stoppedAgain = page.waitForResponse('**/api/stop');
  release();
  await stoppedAgain;
  await showLive(page);
  await expect(movement(page)).toHaveText('keine');
});

test('shows why the robot refuses a motion', async ({ page, fakeRobot }) => {
  await openHopser(page);
  for (let i = 0; i < 32; i++) fakeRobot.motions.set(`voll-${i}`, Buffer.from('{}'));
  await button(page, 'Auf Roboter laden').click();
  await expect(alert(page)).toHaveText('Es sind schon 32 Bewegungen gespeichert');
});

/** Ab jetzt ist der Speicher dieses Browsers voll. */
const fillStorage = (page) => page.evaluate(() => {
  Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); };
});
const undo = (page) => page.locator('#notice').getByRole('button', { name: 'Rückgängig' });

test('undoing a deletion on the robot can be repeated when the connection breaks', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  await button(page, 'Hopser vom Roboter löschen').click();
  await expect(robotList(page)).toHaveCount(0);
  await page.route('**/api/motions/*', (route) => route.abort());
  await undo(page).click();
  await expect(alert(page)).toContainText('noch gelöscht');
  await page.unroute('**/api/motions/*');
  await undo(page).click();
  await expect(robotList(page)).toHaveText(['Hopser']);
  expect(fakeRobot.motions.size).toBe(1);
});

test('undoing a deletion survives an expired login that is closed first', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  await button(page, 'Hopser vom Roboter löschen').click();
  await expect(undo(page)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('robotToken', 'abgelaufen'));
  await undo(page).click();
  await expect(page.getByLabel('Passwort', { exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await undo(page).click();
  await login(page);
  await expect(robotList(page)).toHaveText(['Hopser']);
  expect(fakeRobot.motions.size).toBe(1);
});

test('undo waits while the list is still loading', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  await page.route('**/api/motions', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await button(page, 'Hopser vom Roboter löschen').click();
  await undo(page).click();
  await expect.poll(() => fakeRobot.motions.size).toBe(1);
});

test('stops again when the answer to an overtaken start got lost', async ({ page }) => {
  await openHopser(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/playback', async (route) => {
    await held;
    await route.fetch(); // kommt beim Roboter an, die Antwort aber nicht zurück
    await route.abort();
  });
  const starting = page.waitForRequest('**/api/playback');
  await button(page, 'Auf Roboter abspielen').click();
  await starting;
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
  const stoppedAgain = page.waitForResponse('**/api/stop');
  release();
  await stoppedAgain;
  await showLive(page);
  await expect(movement(page)).toHaveText('keine');
});

test('stop also cancels an action that is refused later because the login expired', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await page.evaluate(() => localStorage.setItem('robotToken', 'abgelaufen'));
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/motions/*', async (route) => {
    await held;
    await route.continue();
  });
  const uploading = page.waitForRequest('**/api/motions/*');
  await button(page, 'Auf Roboter abspielen').click();
  await uploading;
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
  const refused = page.waitForResponse('**/api/motions/*');
  release();
  await refused;
  await logIn(page);
  await page.waitForTimeout(300);
  expect(fakeRobot.motions.size).toBe(0);
});

test('uploads what the editor shows, even if the browser could not save it', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await fillStorage(page);
  await page.getByLabel('Dauer').fill('999');
  await expect(alert(page)).toContainText('nicht speichern');
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  expect(JSON.parse([...fakeRobot.motions.values()][0]).poses[0].durationMs).toBe(999);
});

test('uploads a copy of the motion in the message, not of the open one', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  const [id] = fakeRobot.motions.keys();
  fakeRobot.motions.set(id, Buffer.from(JSON.stringify({ ...JSON.parse(fakeRobot.motions.get(id)), repeat: 7 })));
  await page.getByLabel('Dauer').fill('600');
  await button(page, 'Auf Roboter laden').click();
  await expect(alert(page)).toContainText('andere Fassung');
  await page.locator('#templates').getByRole('button', { name: 'Tanzen', exact: true }).click();
  await button(page, 'Als Kopie laden').click();
  await expect(robotList(page)).toHaveText(['Hopser', 'Hopser 2']);
});

test('logs in even if the browser cannot save the login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Name der Bewegung')).toHaveValue('Winken');
  await fillStorage(page);
  await openRobotPanel(page);
  await login(page);
  await expect(page.getByRole('region', { name: 'Heimnetz' })).toBeVisible();
});

test('stop works and motions can be edited without any browser storage', async ({ page, fakeRobot }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('gesperrt', 'SecurityError'); } }));
  await openNewMotion(page);
  await expect(alert(page)).toContainText('speichert nichts');
  await button(page, 'Auf Roboter laden').click();
  await login(page);
  await expect(robotList(page)).toHaveCount(1);
  expect(fakeRobot.motions.size).toBe(1);
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
});

test('does not search for networks while a waiting motion starts', async ({ page }) => {
  const searches = [];
  page.on('request', (request) => request.url().includes('/api/wifi') && searches.push(request.url()));
  await openNewMotion(page);
  await page.getByLabel('bis zum Stopp').check();
  await button(page, 'Auf Roboter abspielen').click();
  await login(page);
  await expect(movement(page)).toHaveText('Neue Bewegung');
  expect(searches).toEqual([]);
});

test('another click does not push out an undo that waits for the login', async ({ page, fakeRobot }) => {
  await openHopser(page);
  await button(page, 'Auf Roboter laden').click();
  await expect(robotList(page)).toHaveCount(1);
  await button(page, 'Hopser vom Roboter löschen').click();
  await expect(robotList(page)).toHaveCount(0);
  await page.locator('#templates').getByRole('button', { name: 'Tanzen', exact: true }).click();
  await page.evaluate(() => localStorage.setItem('robotToken', 'abgelaufen'));
  await undo(page).click();
  await expect(page.getByLabel('Passwort', { exact: true })).toBeFocused();
  await page.locator('#play-on-robot').dispatchEvent('click');
  await login(page);
  await expect(robotList(page)).toHaveText(['Hopser']);
  expect(fakeRobot.motions.size).toBe(1);
});

test('shows the login form after stop overtook a start with an expired login', async ({ page }) => {
  await page.goto('/');
  await logIn(page);
  await page.evaluate(() => localStorage.setItem('robotToken', 'abgelaufen'));
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/playback', async (route) => {
    await held;
    await route.continue();
  });
  const starting = page.waitForRequest('**/api/playback');
  await button(page, 'Auf Roboter abspielen').click();
  await starting;
  await button(page, 'Stopp').click();
  await expect(alert(page)).toHaveText('Angehalten');
  const stoppedAgain = page.waitForResponse('**/api/stop');
  release();
  await stoppedAgain;
  await button(page, 'Auf Roboter abspielen').click();
  await expect(page.getByLabel('Passwort', { exact: true })).toBeVisible();
});
