// Skriv ut (Lars, 2026-11-29): a presentation's running order with its texts from its info sheet, and the start page's
// list as a sheet from ⋯, each through the system's print dialog, where Spara som PDF is. The dialog itself is the
// operating system's: here window.print keeps what would be printed instead, and GP_SHOTS saves it as a PDF too.
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, backToPresentation, createPresentation, createSong, openAdmin, openEventOf, openInfo, openPresentations, setUpHost } from './flows.ts';
import { sampleDblZip } from '../../../packages/core/test/node/bible-fixtures.ts';
import { solidPng } from './png.ts';
import { catchPrint, printFrame } from './printing.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** What the last Skriv ut… would have printed; with GP_SHOTS, saved as `name`.pdf as Electron prints the window. */
async function printed(desktop: Desktop, name: string): Promise<string> {
  const page = desktop.page;
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed?: string }).printed ?? '')).not.toBe('');
  if (process.env.GP_SHOTS) {
    // Electron prints the window, not the printout's own frame: a copy of the printout in the page for the PDF.
    await page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>('[data-testid="print-frame"]')!;
      document.body.append(frame.contentDocument!.querySelector('.print-root')!.cloneNode(true));
    });
    const pdf = await desktop.app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.printToPDF({ preferCSSPageSize: true })).toString('base64'));
    await page.evaluate(() => document.querySelector('body > .print-root')?.remove());
    writeFileSync(`${process.env.GP_SHOTS}/${name}.pdf`, Buffer.from(pdf, 'base64'));
  }
  return page.evaluate(() => (window as unknown as { printed: string }).printed);
}

/** A presentation with a song commented on and Anna preaching, its event made by her task. */
async function presentationWithAnna(desktop: Desktop) {
  const page = desktop.page;
  await setUpHost(desktop);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden, härlig är Guds himmel']]);
  await createPresentation(page, 'Söndag', '2036-12-07', '11:00');
  await addSongs(page, ['Härlig är jorden']);
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Kommentar' }).click();
  const noting = page.getByRole('dialog', { name: 'Kommentar' });
  await noting.getByLabel('Kommentar').fill('Solo av Bo');
  await noting.getByRole('button', { name: 'Spara' }).click();
  await expect(noting).toHaveCount(0);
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

test('Skriv ut in the info sheet prints a körschema: the running order with its comments and who takes part, without the songs’ texts', async () => {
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
  expect(text).toContain('Solo av Bo');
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
  expect(text).not.toContain('Solo av Bo');
});

test('A programblad leaves out a picture, which is only for the screen, and keeps a programme point', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Bilder');
  await page.getByTestId('image-file').setInputFiles({ name: 'Affisch.png', mimeType: 'image/png', buffer: solidPng(320, 180, [200, 30, 30]) });
  await expect(page.locator('[data-library-item]')).toHaveCount(1);
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden, härlig är Guds himmel']]);
  await createPresentation(page, 'Söndag', '2036-12-07', '11:00');
  await addSongs(page, ['Härlig är jorden']);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Programpunkt' }).click();
  const point = page.getByRole('dialog', { name: 'Ny programpunkt' });
  await point.getByLabel('Till exempel Kollekt eller Bön').fill('Predikan');
  await point.getByRole('button', { name: 'Lägg till' }).click();
  await expect(point).toHaveCount(0);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bild', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByRole('button', { name: 'Affisch.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Lägg till Affisch.png' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  const order = page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');
  await expect(order).toHaveCount(3);
  await expect(order.nth(2)).toContainText('Affisch');
  await (await openInfo(page)).getByRole('button', { name: 'Skriv ut…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skriv ut' });
  await dialog.getByRole('radio', { name: /^Programblad/ }).click();
  await catchPrint(page);

  // Act
  await dialog.getByRole('button', { name: 'Skriv ut', exact: true }).click();

  // Assert
  const text = await printed(host, 'print-programme-points');
  expect(text).toContain('Härlig är jorden');
  expect(text).toContain('Predikan');
  expect(text).not.toContain('Affisch');
});

test('A programblad prints a Bible reading’s verse numbers raised, not as plain text', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Biblar');
  await page.getByTestId('bible-file').setInputFiles({ name: 'web.zip', mimeType: 'application/zip', buffer: Buffer.from(sampleDblZip()) });
  await expect(page.getByTestId('bible-import-message')).toContainText('Importerade');
  await createPresentation(page, 'Söndag', '2036-12-07', '11:00');
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bibeltext', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  const search = picker.getByLabel('Sök bok, kapitel och vers (t.ex. Joh 3:16 eller Psaltaren 23)');
  await search.fill('Joh 3:16-17');
  await search.press('Control+Enter');
  await expect(page.getByRole('status').getByText('har lagts till')).toBeVisible();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await (await openInfo(page)).getByRole('button', { name: 'Skriv ut…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Skriv ut' });
  await dialog.getByRole('radio', { name: /^Programblad/ }).click();
  await catchPrint(page);

  // Act
  await dialog.getByRole('button', { name: 'Skriv ut', exact: true }).click();

  // Assert
  await printed(host, 'print-programme-verses');
  await expect(printFrame(page).getByTestId('print-root').locator('sup.verse-number')).toHaveText(['16', '17']);
  await expect(printFrame(page).getByTestId('print-root')).toContainText('For God so loved the world');
  // Its reference once, as its title, the translation beside it.
  await expect(printFrame(page).getByTestId('print-root').getByText('Johannes 3:16-17')).toHaveCount(1);
  await expect(printFrame(page).getByTestId('print-root').locator('h2')).toHaveText(/^Johannes 3:16-17\s*WEB$/); // out of sight on the screen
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
