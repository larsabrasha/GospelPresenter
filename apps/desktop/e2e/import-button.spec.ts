// The libraries' Importera, the blue +, without a mouse (issue 77, PLAT-R27): Tab reaches it, ↵, Space, N and the
// menu bar's Ny open the system's file picker, and it is a button named Importera to a screen reader.
import { expect, test, type Page } from '@playwright/test';
import { sampleDblZip } from '../../../packages/core/test/node/bible-fixtures.ts';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, openAdmin, setUpHost } from './flows.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

async function ready(): Promise<Page> {
  host = await launch();
  await setUpHost(host);
  return host.page;
}

/** The files the system's picker is asked for as `key` is pressed. */
async function pickerBy(page: Page, key: string) {
  const [picker] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5_000 }), page.keyboard.press(key)]);
  return picker;
}

const picture = (name: string) => ({ name, mimeType: 'image/png', buffer: solidPng(320, 180, [200, 30, 30]) });
const plus = (page: Page) => page.getByRole('button', { name: 'Importera', exact: true });

test('the + of Bilder is reached by Tab, and Enter, Space and N each open the file picker', async () => {
  const page = await ready();
  await openAdmin(page, 'Bilder');
  await page.getByTestId('image-file').setInputFiles(picture('Ett.png'));
  await expect(page.locator('[data-library-item]')).toHaveCount(1);
  await page.getByRole('searchbox').last().focus();

  // By Tab alone, from the page's search: round the page, whatever stands between.
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(plus(page)).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0], timeout: 10_000 });
  await pickerBy(page, 'Enter');
  await pickerBy(page, 'Space');
  const picker = await pickerBy(page, 'n');
  expect(picker.isMultiple()).toBe(true);
  await picker.setFiles(picture('Två.png'));

  await expect(page.locator('[data-library-item]')).toHaveCount(2);
  // The focus is where it was, to go on from.
  await expect(plus(page)).toBeFocused();
});

test('Ny in the menu bar opens the file picker in Bilder, Biblar, Ljud and Videor, also long after the last click in the page', async () => {
  const page = await ready();
  for (const library of ['Bilder', 'Biblar', 'Ljud', 'Videor']) {
    await openAdmin(page, library);
    await expect(page.getByRole('heading', { name: library, level: 1, exact: true })).toBeVisible(); // not Sånger, which is there first
    await expect(page.getByRole('button', { name: /^Importera/ })).toBeVisible();
    // Chromium lets a page open a file picker for some seconds after a click.
    await page.waitForFunction(() => !navigator.userActivation.isActive);

    await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5_000 }),
      host!.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find((i) => i.label === 'Arkiv')!.submenu!.items[0]!.click()),
    ]);

    await closeAdmin(page);
  }
});

test('N opens the file picker in Biblar, Ljud and Videor too, and in one with nothing in it yet', async () => {
  const page = await ready();
  await openAdmin(page, 'Biblar');
  await page.getByTestId('bible-file').setInputFiles({ name: 'web.zip', mimeType: 'application/zip', buffer: Buffer.from(sampleDblZip()) });
  await expect(page.locator('[data-library-item]')).toHaveCount(1);
  await expect(plus(page)).toBeEnabled(); // not while the import is still at its last step
  await pickerBy(page, 'n');
  await closeAdmin(page);

  for (const library of ['Ljud', 'Videor']) {
    await openAdmin(page, library);
    await expect(page.getByRole('heading', { name: library, level: 1, exact: true })).toBeVisible(); // not Sånger, which is there first
    await expect(page.getByRole('button', { name: /^Importera/ })).toBeVisible();
    await pickerBy(page, 'n');
    await closeAdmin(page);
  }
});
