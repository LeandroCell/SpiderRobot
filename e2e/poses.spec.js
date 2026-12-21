import { expect, openNewMotion, test } from './robot-test.js';

const poses = (page) => page.getByRole('listbox', { name: 'Posen' }).getByRole('option');
const selected = (page) => page.getByRole('option', { selected: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const angle = (page, name) => page.getByRole('spinbutton', { name: `${name}, Grad` });

test.beforeEach(({ page }) => openNewMotion(page));

test('adds, duplicates, moves and removes poses with the mouse', async ({ page }) => {
  await expect(poses(page)).toHaveCount(1);
  await button(page, 'Pose hinzufügen').click();
  await page.getByLabel('Dauer').fill('500');
  await button(page, 'Duplizieren').click();
  await expect(page.getByRole('heading', { name: 'Pose 3 von 3' })).toBeVisible();
  await page.getByLabel('Dauer').fill('700');
  await button(page, 'Pose nach links schieben').click();
  await expect(poses(page)).toContainText(['300 ms', '700 ms', '500 ms']);
  await expect(selected(page)).toContainText('700 ms');
  await button(page, 'Löschen').click();
  await expect(poses(page)).toContainText(['300 ms', '500 ms']);
  await poses(page).first().click();
  await button(page, 'Löschen').click();
  await expect(poses(page)).toContainText(['500 ms']);
  await expect(button(page, 'Löschen')).toBeDisabled();
});

test('works with the keyboard alone', async ({ page }) => {
  await button(page, 'Pose hinzufügen').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await selected(page).focus();
  await expect(selected(page)).toContainText('3');
  await page.keyboard.press('Home');
  await expect(poses(page).first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(poses(page).nth(1)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Dauer')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('slider', { name: 'Vorn links, Hüfte' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(angle(page, 'Vorn links, Hüfte')).toHaveValue('180');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('77');
  await expect(page.getByRole('slider', { name: 'Vorn links, Hüfte' })).toHaveValue('77');
  await page.keyboard.press('Control+z');
  await expect(angle(page, 'Vorn links, Hüfte')).toHaveValue('180');
  await page.keyboard.press('Control+z');
  await expect(angle(page, 'Vorn links, Hüfte')).toHaveValue('45');
  await page.keyboard.press('Control+y');
  await expect(angle(page, 'Vorn links, Hüfte')).toHaveValue('180');
  await selected(page).focus();
  await page.keyboard.press('Delete');
  await expect(poses(page)).toHaveCount(2);
  await expect(selected(page)).toBeFocused();
});

test('moving a slider to the right always moves the leg forward or up', async ({ page }) => {
  for (const [name, right] of [
    ['Vorn links, Hüfte', '0'], ['Vorn rechts, Hüfte', '180'], ['Hinten links, Hüfte', '0'], ['Hinten rechts, Hüfte', '180'],
    ['Vorn links, Knie', '180'], ['Vorn rechts, Knie', '0'], ['Hinten links, Knie', '0'], ['Hinten rechts, Knie', '180'],
  ]) {
    const slider = page.getByRole('slider', { name });
    await slider.scrollIntoViewIfNeeded();
    const { width, height } = await slider.boundingBox();
    await slider.click({ position: { x: width - 2, y: height / 2 } });
    await expect(slider, name).toHaveValue(right);
  }
});

test('dragging a slider is one undo step', async ({ page }) => {
  const slider = page.getByRole('slider', { name: 'Vorn rechts, Hüfte' });
  await slider.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await slider.boundingBox();
  await page.mouse.move(x + width * 0.75, y + height / 2);
  await page.mouse.down();
  for (const part of [0.6, 0.5, 0.4, 0.3]) await page.mouse.move(x + width * part, y + height / 2);
  await page.mouse.up();
  await expect(slider).not.toHaveValue('135');
  await button(page, 'Rückgängig').click();
  await expect(slider).toHaveValue('135');
  await expect(button(page, 'Rückgängig')).toBeDisabled();
});

test('refuses impossible values and goes back to the last valid one', async ({ page }) => {
  const hip = angle(page, 'Vorn links, Hüfte');
  await hip.fill('181');
  await expect(page.getByRole('slider', { name: 'Vorn links, Hüfte' })).toHaveValue('45');
  await hip.blur();
  await expect(hip).toHaveValue('45');
  await page.getByLabel('Dauer').fill('');
  await page.getByLabel('Dauer').blur();
  await expect(page.getByLabel('Dauer')).toHaveValue('300');
  const name = page.getByLabel('Name der Bewegung');
  await name.fill('   ');
  await name.blur();
  await expect(name).toHaveValue('Neue Bewegung');
});

test('says when the servo pauses make a pose longer', async ({ page }) => {
  await page.getByLabel('Dauer').fill('100');
  await expect(page.getByText('Dauert 160 ms')).toBeVisible();
  await page.getByLabel('Dauer').fill('160');
  await expect(page.getByText('Dauert 160 ms')).toBeHidden();
});

test('switches between the draft and the live robot', async ({ page }) => {
  await button(page, 'Roboter live').click();
  await expect(page.getByRole('heading', { name: 'Roboter jetzt' })).toBeVisible();
  await expect(page.getByRole('listbox', { name: 'Posen' })).toBeHidden();
  await button(page, 'Entwurf').click();
  await expect(page.getByRole('listbox', { name: 'Posen' })).toBeVisible();
});

test('stop stays visible while editing', async ({ page }) => {
  await angle(page, 'Hinten rechts, Knie').focus();
  await expect(button(page, 'Stopp')).toBeInViewport({ ratio: 1 });
});
