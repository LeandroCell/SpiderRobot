import { readFile } from 'node:fs/promises';
import { expect, openNewMotion, test } from './robot-test.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const own = (page) => page.getByRole('list', { name: 'Eigene Bewegungen' });
const ownNames = (page) => own(page).getByRole('listitem');
const name = (page) => page.getByLabel('Name der Bewegung');
const poseCount = (page) => page.getByRole('listbox', { name: 'Posen' }).getByRole('option');
const template = (page, title) => page.getByRole('list', { name: 'Vorlagen von Sesame' }).getByRole('button', { name: title, exact: true });
const motionFile = (title, text) => ({ name: title, mimeType: 'application/json', buffer: Buffer.from(text) });

test('starts with a template to look at and changes nothing in it', async ({ page }) => {
  await page.goto('/');
  await expect(name(page)).toHaveValue('Winken');
  await expect(name(page)).toBeDisabled();
  await expect(poseCount(page)).toHaveCount(12);
  await expect(page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' })).toBeDisabled();
  await poseCount(page).first().click();
  await page.keyboard.press('Delete');
  await expect(poseCount(page)).toHaveCount(12);
  await expect(page.getByRole('list', { name: 'Vorlagen von Sesame' }).getByRole('listitem')).toHaveCount(19);
});

test('copies a template, changes it and finds it again after a reload', async ({ page }) => {
  await page.goto('/');
  await template(page, 'Tanzen').click();
  await button(page, 'Kopieren').click();
  await expect(ownNames(page)).toHaveText(['Tanzen']);
  await page.getByLabel('Dauer').fill('555');
  await name(page).fill('Mein Tanz');
  await expect(ownNames(page)).toHaveText(['Mein Tanz']);
  await page.reload();
  await expect(name(page)).toHaveValue('Mein Tanz');
  await expect(page.getByLabel('Dauer')).toHaveValue('555');
  await template(page, 'Tanzen').click();
  await expect(page.getByLabel('Dauer')).not.toHaveValue('555');
});

test('numbers copies with the same name', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Kopieren').click();
  await button(page, 'Kopieren').click();
  await button(page, 'Kopieren').click();
  await expect(ownNames(page)).toHaveText(['Winken', 'Winken 2', 'Winken 3']);
  await expect(name(page)).toHaveValue('Winken 3');
});

test('deleting can be undone', async ({ page }) => {
  await openNewMotion(page);
  await page.getByLabel('Dauer').fill('777');
  await button(page, 'Neue Bewegung löschen').click();
  await expect(ownNames(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText('„Neue Bewegung“ gelöscht');
  await page.locator('#notice').getByRole('button', { name: 'Rückgängig' }).click();
  await expect(ownNames(page)).toHaveText(['Neue Bewegung']);
  await expect(page.getByLabel('Dauer')).toHaveValue('777');
});

test('saves a motion as a file and loads it again', async ({ page }) => {
  await openNewMotion(page);
  await name(page).fill('Hüpfen: hoch/weit');
  await page.getByLabel('Dauer').fill('444');
  const downloading = page.waitForEvent('download');
  await button(page, 'Datei sichern').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Hüpfen- hoch-weit.json');
  const text = await readFile(await download.path(), 'utf8');
  await button(page, 'Hüpfen: hoch/weit löschen').click();
  await page.locator('#file').setInputFiles(motionFile('x.json', text));
  await expect(name(page)).toHaveValue('Hüpfen: hoch/weit');
  await expect(page.getByLabel('Dauer')).toHaveValue('444');
  await expect(ownNames(page)).toHaveCount(1);
});

test('explains why a file cannot be loaded and keeps the open motion', async ({ page }) => {
  await openNewMotion(page);
  const broken = await readFile('fixtures/motions/invalid/angle-too-large.json', 'utf8');
  await page.locator('#file').setInputFiles(motionFile('kaputt.json', broken));
  await expect(page.getByRole('alert')).toHaveText(/„kaputt.json“ lässt sich nicht laden. Pose 1: Winkel R1 muss eine ganze Zahl/);
  await expect(ownNames(page)).toHaveCount(1);
  await page.locator('#file').setInputFiles(motionFile('notiz.txt', 'Hallo'));
  await expect(page.getByRole('alert')).toContainText('kein gültiges JSON');
  await button(page, 'Meldung schließen').click();
  await expect(page.getByRole('alert')).toHaveText('');
});

test('shows names as text, never as HTML', async ({ page }) => {
  await openNewMotion(page);
  await name(page).fill('<img src=x onerror=1>');
  await expect(ownNames(page)).toHaveText(['<img src=x onerror=1>']);
  await expect(page.locator('#own-motions img')).toHaveCount(0);
});

test('warns when the browser cannot save, before anything is lost', async ({ page }) => {
  await openNewMotion(page);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
  await page.getByLabel('Dauer').fill('600');
  await expect(page.getByRole('alert')).toContainText('nicht speichern');
  await template(page, 'Stehen').click();
  await expect(page.getByRole('alert')).toContainText('gehen dabei verloren');
  await expect(page.getByLabel('Dauer')).toHaveValue('600');
  const closing = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await closing;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await page.getByRole('button', { name: 'Trotzdem öffnen' }).click();
  await expect(name(page)).toHaveValue('Stehen');
});

test('two tabs do not overwrite each other', async ({ page, context }) => {
  await openNewMotion(page);
  const second = await context.newPage();
  await second.goto('/');
  await expect(name(second)).toHaveValue('Neue Bewegung');
  await second.getByLabel('Dauer').fill('888');
  await expect(page.getByLabel('Dauer')).toHaveValue('888');
  await page.getByRole('spinbutton', { name: 'Vorn links, Hüfte' }).fill('12');
  await expect(second.getByRole('spinbutton', { name: 'Vorn links, Hüfte' })).toHaveValue('12');
  await expect(second.getByLabel('Dauer')).toHaveValue('888');
});

test('a damaged entry is shown and can be removed', async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem('done') ?? (localStorage.setItem('motion:alt', '{'), localStorage.setItem('done', '1')));
  await page.goto('/');
  await expect(ownNames(page)).toHaveText(['alt (beschädigt)']);
  await button(page, 'alt löschen').click();
  await expect(ownNames(page)).toHaveCount(0);
});

test('still works without the templates', async ({ page }) => {
  await page.route('**/templates.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Vorlagen ließen sich nicht laden');
  await expect(name(page)).toHaveValue('Neue Bewegung');
});

test('chooses a motion on the phone and is back at the robot', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'nur auf dem Handy');
  await page.goto('/');
  await page.getByRole('link', { name: 'Bewegungen' }).click();
  await template(page, 'Krabbe').click();
  await expect(name(page)).toHaveValue('Krabbe');
  await expect(name(page)).toBeInViewport();
});

test('offers undo again when the browser is full by then', async ({ page }) => {
  await openNewMotion(page);
  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); };
  });
  await button(page, 'Neue Bewegung löschen').click();
  await button(page, 'Rückgängig').click();
  await expect(page.getByRole('alert')).toContainText('kein Platz');
  const download = page.waitForEvent('download');
  await page.locator('#notice').getByRole('button', { name: 'Als Datei sichern' }).click();
  expect((await download).suggestedFilename()).toBe('Neue Bewegung.json');
  await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
  await button(page, 'Rückgängig').click();
  await expect(ownNames(page)).toHaveText(['Neue Bewegung']);
});

test('keeps redo when another tab saves the same content', async ({ page, context }) => {
  await openNewMotion(page);
  await page.getByLabel('Dauer').fill('600');
  await button(page, 'Rückgängig').click();
  const second = await context.newPage();
  await second.goto('/');
  await second.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith('motion:'));
    const entry = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...entry, robotVersion: entry.motion }));
  });
  await page.waitForTimeout(200);
  await expect(button(page, 'Wiederholen')).toBeEnabled();
});

test('offers to keep the open motion when another tab deletes it', async ({ page, context }) => {
  await openNewMotion(page);
  const second = await context.newPage();
  await second.goto('/');
  await button(second, 'Neue Bewegung löschen').click();
  await expect(page.getByRole('alert')).toContainText('in einem anderen Tab gelöscht');
  await button(page, 'Behalten').click();
  await expect(ownNames(page)).toHaveText(['Neue Bewegung']);
});

test('opens an own motion without waiting for the templates', async ({ page }) => {
  await openNewMotion(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/templates.json', async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(name(page)).toHaveValue('Neue Bewegung');
  await page.getByLabel('Dauer').fill('700');
  release();
  await expect(template(page, 'Tanzen')).toBeVisible();
  await expect(page.getByLabel('Dauer')).toHaveValue('700');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key === 'motion:null'))).toEqual([]);
});

test('starts with a new motion when there are only damaged ones and no templates', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('motion:alt', '{'));
  await page.route('**/templates.json', (route) => route.abort());
  await page.goto('/');
  await expect(name(page)).toHaveValue('Neue Bewegung');
  await expect(name(page)).toBeEnabled();
  await button(page, 'Neue Bewegung löschen').click();
  await expect(ownNames(page)).toHaveText(['alt (beschädigt)', 'Neue Bewegung']);
});

test('undoing a deletion brings back changes the browser could not save', async ({ page }) => {
  await openNewMotion(page);
  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); };
  });
  await page.getByLabel('Dauer').fill('999');
  await button(page, 'Neue Bewegung löschen').click();
  await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
  await button(page, 'Rückgängig').click();
  await expect(name(page)).toHaveValue('Neue Bewegung');
  await expect(page.getByLabel('Dauer')).toHaveValue('999');
});
