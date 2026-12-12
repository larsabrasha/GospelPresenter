// Skriv ut (Lars, 2026-11-29): a presentation's running order with its texts from its info sheet, and the start page's
// list as a sheet from ⋯, each through the system's print dialog, where Spara som PDF is. The dialog itself is the
// operating system's: here window.print keeps what would be printed instead, and GP_SHOTS saves it as a PDF too.
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, backToPresentation, createPresentation, createSong, openEventOf, openInfo, openPresentations, setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** window.print, in place of the dialog: what `.print-root` holds is kept, and a PDF of the page saved when asked. */
async function catchPrint(page: Page) {
  await page.evaluate(() => {
    window.print = () => {
      (window as unknown as { printed: string }).printed = document.querySelector('.print-root')?.textContent ?? '';
    };
  });
}

/** What the last Skriv ut… would have printed; with GP_SHOTS, saved as `name`.pdf as Electron prints the window. */
async function printed(desktop: Desktop, name: string): Promise<string> {
  const page = desktop.page;
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed?: string }).printed ?? '')).not.toBe('');
  if (process.env.GP_SHOTS) {
    const pdf = await desktop.app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.printToPDF({ preferCSSPageSize: true })).toString('base64'));
    writeFileSync(`${process.env.GP_SHOTS}/${name}.pdf`, Buffer.from(pdf, 'base64'));
  }
  return page.evaluate(() => (window as unknown as { printed: string }).printed);
}

/** A presentation with a song and Anna preaching, its event made by her task. */
async function presentationWithAnna(desktop: Desktop) {
  const page = desktop.page;
  await setUpHost(desktop);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden, härlig är Guds himmel']]);
  await createPresentation(page, 'Söndag', '2036-12-07', '11:00');
  await addSongs(page, ['Härlig är jorden']);
  await openEventOf(page);
  await page.getByRole('button', { name: 'Lägg till medverkande' }).click();
  await page.getByLabel('Medverkar som').fill('Predikan');
  await page.getByLabel('Medverkar som').press('Enter');
  await page.getByRole('combobox', { name: 'Predikan' }).fill('Ann');
  await page.getByRole('option', { name: /Anna/ }).click();
  await expect(page.getByRole('link', { name: 'Anna', exact: true })).toBeVisible();
  await backToPresentation(page);
}

/** The print dialog, opened from the info sheet of presentationWithAnna's presentation. */
async function openPrintDialog(desktop: Desktop) {
  const page = desktop.page;
  await presentationWithAnna(desktop);
  await (await openInfo(page)).getByRole('button', { name: 'Skriv ut…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skriv ut' });
  await expect(dialog.getByTestId('print-pages')).toContainText('1 sida');
  await catchPrint(page);
  return dialog;
}

test('Skriv ut in the info sheet prints a körschema: the running order and who takes part, without the songs’ texts', async () => {
  // Arrange
  host = await launch();
  const dialog = await openPrintDialog(host);

  if (process.env.GP_SHOTS) {
    await host.page.waitForFunction(() => document.getAnimations().length === 0);
    await host.page.screenshot({ path: `${process.env.GP_SHOTS}/print-dialog.png` });
  }

  // Act
  await dialog.getByRole('button', { name: 'Skriv ut', exact: true }).click();

  // Assert
  const text = await printed(host, 'print-run-sheet');
  expect(text).toContain('Söndag');
  expect(text).toContain('Predikan');
  expect(text).toContain('Anna');
  expect(text).toContain('Härlig är jorden');
  expect(text).toContain('Utskriven');
  expect(text).not.toContain('härlig är Guds himmel');
});

test('Skriv ut on the event’s page prints its körschema, its presentation’s running order with who takes part', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await presentationWithAnna(host);
  await openPresentations(page);
  await page.getByRole('link', { name: /^Söndag/ }).first().click();
  await page.getByRole('button', { name: 'Skriv ut…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skriv ut' });
  await dialog.getByRole('radio', { name: /^Körschema/ }).click();
  await expect(dialog.getByTestId('print-pages')).toContainText('1 sida');
  await catchPrint(page);

  // Act
  await dialog.getByRole('button', { name: 'Skriv ut', exact: true }).click();

  // Assert
  const text = await printed(host, 'print-event');
  expect(text).toContain('Söndag');
  expect(text).toContain('Anna');
  expect(text).toContain('Härlig är jorden');
});

test('A programblad prints the songs’ texts, without who takes part', async () => {
  // Arrange
  host = await launch();
  const dialog = await openPrintDialog(host);
  await dialog.getByRole('radio', { name: /^Programblad/ }).click();

  // Act
  await dialog.getByRole('button', { name: 'Skriv ut', exact: true }).click();

  // Assert
  const text = await printed(host, 'print-programme');
  expect(text).toContain('Härlig är jorden, härlig är Guds himmel');
  expect(text).not.toContain('Anna');
});

test('The print dialog opens with the kind and paper chosen last time', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  const dialog = await openPrintDialog(host);
  await dialog.getByRole('radio', { name: /^Programblad/ }).click();
  await dialog.getByRole('radio', { name: 'A4' }).click();
  await dialog.getByRole('button', { name: 'Stäng' }).click();

  // Act
  await (await openInfo(page)).getByRole('button', { name: 'Skriv ut…', exact: true }).click();

  // Assert
  await expect(dialog.getByRole('radio', { name: /^Programblad/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'A4' })).toBeChecked();
  await expect(dialog.getByTestId('print-pages')).toContainText('A4');
});

test('Skriv ut in the start page’s ⋯ prints the list as a sheet, a column for each kind of participant', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Söndag', '2036-12-07', '11:00');
  await openEventOf(page);
  await page.getByRole('button', { name: 'Lägg till medverkande' }).click();
  await page.getByLabel('Medverkar som').fill('Ljud');
  await page.getByLabel('Medverkar som').press('Enter');
  await expect(page.getByRole('combobox', { name: 'Ljud' })).toBeVisible();
  await openPresentations(page);
  await catchPrint(page);

  // Act
  await page.getByRole('button', { name: 'Fler val' }).click();
  await page.getByRole('menuitem', { name: 'Skriv ut…' }).click();

  // Assert: the event, its column, and a dash where no one takes part yet.
  const text = await printed(host, 'print-events');
  expect(text).toContain('Kommande händelser');
  expect(text).toContain('Söndag');
  expect(text).toContain('Ljud');
  expect(text).toContain('–');
});
