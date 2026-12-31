// Kortkommandon med ett tecken, the switch under Mina inställningar (issue 82, PLAT-R29; WCAG 2.1.4): off, a letter, a
// number or a sign said to a computer that writes what it hears does nothing, and the other keys work as before.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, closeAdmin, createPresentation, createSong, openAdmin, openPresentations, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const letterKeys = (page: Page) => page.getByRole('switch', { name: /^Kortkommandon med ett tecken/ });

/** Clicks a choice of the app's menu bar, found by its id. */
const choose = (id: string) => host!.app.evaluate(({ Menu }, menuId) => Menu.getApplicationMenu()?.getMenuItemById(menuId)?.click(), id);

/** The switch turned off, as a user does. */
async function turnOff(page: Page) {
  await openAdmin(page, 'Mina inställningar');
  await expect(letterKeys(page)).toBeChecked();
  await letterKeys(page).uncheck();
  await closeAdmin(page);
}

test('with one-character shortcuts off, no letter or sign does anything, also after a reload, and ⌘K still does', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await turnOff(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true })).toBeVisible();

  // Act: a new event, the search, Inställningar, the help, and to the songs.
  for (const key of ['n', '/', ',', '?', 'g', 's']) await page.keyboard.press(key);

  // Assert: ⌘K opens after them all, so none of them had opened anything by then; and it shows no key that is off.
  await page.keyboard.press('ControlOrMeta+k');
  const palette = page.getByRole('dialog');
  await expect(palette).toHaveCount(1);
  await expect(palette).toHaveAccessibleName('Sök i allt');
  await palette.getByRole('searchbox', { name: 'Sök i allt' }).fill('Gå till Sånger');
  await expect(palette.getByRole('option', { name: /Gå till Sånger/ })).toBeVisible();
  await expect(palette.getByLabel('G S', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openAdmin(page, 'Mina inställningar');
  await expect(letterKeys(page)).not.toBeChecked();
});

test('with one-character shortcuts off, the arrows, ↵, Space, Page Down and Escape present as before, and B does not black', async () => {
  // Arrange: a song of four parts, shown from its first.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await turnOff(page);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två'], ['Verse 3', 'A tre'], ['Verse 4', 'A fyra']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const tile = (n: number) => page.getByRole('button', { name: `Sång A ${n}`, exact: true });
  const ready = page.locator('[data-picked="true"]');
  await tile(1).click();
  await expect(tile(1)).toHaveAttribute('data-current', 'true');

  // Act and assert
  await page.keyboard.press('Enter');
  await expect(tile(2)).toHaveAttribute('data-current', 'true');
  await page.keyboard.press('Space');
  await expect(tile(3)).toHaveAttribute('data-current', 'true');
  await page.keyboard.press('PageDown');
  await expect(tile(4)).toHaveAttribute('data-current', 'true');
  // Neither black nor the number typed: ← makes ready the slide before the one still shown.
  for (const key of ['b', '.', '2', 'ArrowLeft']) await page.keyboard.press(key);
  await expect(ready).toHaveAttribute('aria-label', 'Sång A 3');
  await expect(tile(4)).toHaveAttribute('data-current', 'true');
  await page.keyboard.press('Escape');
  await expect(ready).toHaveCount(0);
});

test('with one-character shortcuts off, the menu bar and ⌘K still open the help, and the menu’s Rensa blacks the screen', async () => {
  // Arrange: a slide shown.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await turnOff(page);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.getByRole('button', { name: 'Sång A 1', exact: true }).click();
  const shown = page.locator('[data-current="true"]');
  await expect(shown).toHaveCount(1);
  const help = page.getByRole('dialog', { name: 'Kortkommandon' });

  // Act and assert
  await choose('help');
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('searchbox', { name: 'Sök i allt' }).fill('Visa kortkommandon');
  await page.getByRole('option', { name: /Visa kortkommandon/ }).click();
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await choose('black');
  await expect(shown).toHaveCount(0);
});

test('turned on again, a letter works at once', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await turnOff(page);
  await openAdmin(page, 'Mina inställningar');
  await letterKeys(page).check();
  await openPresentations(page);

  // Act
  await page.keyboard.press('n');

  // Assert
  await expect(page.getByRole('dialog', { name: 'Ny händelse' })).toBeVisible();
});
