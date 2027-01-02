// A bug report's screenshots (docs/bug-reports.md, issue 158): up to five, several at once or one at a time, each small
// with a ✕; what is removed is never sent, a file it cannot take leaves the rest, and five fit together whatever they show.
import { expect, test, type Page, type Request } from '@playwright/test';
import { BUG_REPORT_LIMITS } from '@gp/core';
import { launch, type Desktop } from './apps.ts';
import { checkAccessibility, openAdmin, openMine, setUpHost, superMode } from './flows.ts';
import { noisePng, solidPng } from './png.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const file = (name: string, buffer = solidPng(320, 180, [200, 30, 30]), mimeType = 'image/png') => ({ name, mimeType, buffer });
const files = (n: number) => Array.from({ length: n }, (_, i) => file(`Bild ${i + 1}.png`, solidPng(320, 180, [40 * i, 90, 200])));

const report = (page: Page) => page.getByRole('dialog', { name: 'Rapportera fel' });
const shots = (page: Page) => report(page).getByTestId('report-shot');
const sources = (page: Page) => shots(page).evaluateAll((all) => all.map((i) => (i as HTMLImageElement).src));
const addButton = (page: Page) => report(page).getByRole('button', { name: 'Lägg till skärmbilder' });

/** The host set up and the report open, with the window the desktop app took as its first screenshot. */
async function reporting(): Promise<Page> {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.getByTestId('me').click();
  await page.getByRole('menuitem', { name: 'Rapportera fel' }).click();
  await expect(shots(page)).toHaveCount(1);
  return page;
}

/** Sends the report and answers with the screenshots that went to the server. */
async function send(page: Page): Promise<string[]> {
  const sent = page.waitForRequest((r: Request) => r.method() === 'POST' && r.url().endsWith('/api/reports'));
  await report(page).getByRole('button', { name: 'Skicka' }).click();
  const request = await sent;
  expect((await request.response())!.status()).toBe(200);
  await page.getByRole('button', { name: 'Klar' }).click();
  const body = request.postDataJSON() as { shot: string | null; moreShots: string[] };
  return [...(body.shot ? [body.shot] : []), ...body.moreShots];
}

test('five screenshots are sent, but not the one removed, and both the Superadmin and the one who reported see them', async () => {
  const page = await reporting();
  await report(page).getByLabel('Vad hände?').fill('Fel på flera skärmar');
  await page.getByTestId('report-file').setInputFiles(files(2));
  await expect(report(page).getByRole('status')).toHaveText('3 av 5 skärmbilder');
  const [, removed] = await sources(page);

  await report(page).getByRole('button', { name: 'Ta bort skärmbild 2' }).click();
  await page.getByTestId('report-file').setInputFiles(files(5).slice(2));
  await expect(shots(page)).toHaveCount(5);
  const shown = await sources(page);

  await report(page).getByText('Visa allt som skickas').click();
  await expect(report(page).getByTestId('report-sent-shot')).toHaveCount(5);
  expect(await report(page).getByTestId('report-sent-shot').evaluateAll((all) => all.map((i) => (i as HTMLImageElement).src))).toEqual(shown);

  const sent = await send(page);
  expect(sent).toEqual(shown);
  expect(sent).not.toContain(removed);

  await openMine(page, 'Mina felrapporter');
  await page.getByRole('link', { name: /Fel på flera skärmar/ }).click();
  await expect(page.getByTestId('my-report-shot')).toHaveCount(5);
  await superMode(page);
  await openAdmin(page, 'Felrapporter');
  await page.getByRole('link', { name: /Fel på flera skärmar/ }).click();
  await expect(page.getByTestId('report-detail-shot')).toHaveCount(5);
});

test('at five the button says so and opens nothing, and the files that did not fit are named', async () => {
  const page = await reporting();

  await page.getByTestId('report-file').setInputFiles(files(6));

  await expect(shots(page)).toHaveCount(5);
  await expect(report(page).getByRole('status')).toHaveText('5 skärmbilder är max');
  await expect(report(page).getByRole('alert')).toHaveText('Högst 5 skärmbilder får plats. Inte med: Bild 5.png, Bild 6.png');
  await expect(addButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('report-file')).toBeDisabled();
});

test('a file that is no picture or too large is named with why, and the other pictures and the text stay', async () => {
  const page = await reporting();
  await report(page).getByLabel('Vad hände?').fill('Texten ligger kvar');

  await page.getByTestId('report-file').setInputFiles([
    file('Anteckning.txt', Buffer.from('hej'), 'text/plain'),
    file('Bra.png'),
    file('Trasig.png', Buffer.from('ingen bild')),
    file('Stor.png', Buffer.alloc(11 * 1024 * 1024)),
  ]);

  await expect(report(page).getByRole('alert').getByRole('paragraph')).toHaveText([
    'Anteckning.txt: bara JPG, PNG, WebP och GIF kan importeras.',
    'Trasig.png: filen är ingen giltig bild.',
    'Stor.png: bilden är tom eller större än 10 MB.',
  ]);
  await expect(shots(page)).toHaveCount(2);
  await expect(report(page).getByLabel('Vad hände?')).toHaveValue('Texten ligger kvar');
});

test('five pictures of noise, the hardest to make small, fit together, the window taken too', async () => {
  const large = noisePng(1400, 1000);
  const page = await reporting();
  await report(page).getByRole('button', { name: 'Avbryt' }).click();
  // The window as the desktop app would take it, were it full of noise.
  await host!.app.evaluate(({ ipcMain }, url) => {
    ipcMain.removeHandler('capture-page');
    ipcMain.handle('capture-page', () => url);
  }, `data:image/png;base64,${large.toString('base64')}`);
  await page.getByTestId('me').click();
  await page.getByRole('menuitem', { name: 'Rapportera fel' }).click();
  await expect(shots(page)).toHaveCount(1);

  await page.getByTestId('report-file').setInputFiles([1, 2, 3, 4].map((n) => file(`Brus ${n}.png`, large)));
  await expect(shots(page)).toHaveCount(5);
  await report(page).getByLabel('Vad hände?').fill('Brus');

  const sent = await send(page);
  expect(sent).toHaveLength(5);
  expect(sent.join('').length).toBeLessThanOrEqual(BUG_REPORT_LIMITS.shot);
});

test('sent without the network, the report stays with its text and screenshots, and one removed then is not in what is sent again', async () => {
  const page = await reporting();
  await report(page).getByLabel('Vad hände?').fill('Utan nät');
  await page.getByTestId('report-file').setInputFiles(files(2));
  await expect(shots(page)).toHaveCount(3);
  await page.route('**/api/reports', (r) => r.abort(), { times: 1 });

  await report(page).getByRole('button', { name: 'Skicka' }).click();
  await expect(report(page).getByRole('alert')).toHaveText('Det gick inte att skicka. Kolla nätet och försök igen.');
  await expect(report(page).getByLabel('Vad hände?')).toHaveValue('Utan nät');
  await report(page).getByRole('button', { name: 'Ta bort skärmbild 1' }).click();
  const left = await sources(page);

  expect(left).toHaveLength(2);
  expect(await send(page)).toEqual(left);
});

test('the keys alone add and remove screenshots, and the focus goes on to the next one', async () => {
  const page = await reporting();
  await addButton(page).focus();
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(files(2));
  await expect(shots(page)).toHaveCount(3);
  const remove = (n: number) => report(page).getByRole('button', { name: `Ta bort skärmbild ${n}` });

  await remove(2).focus();
  await page.keyboard.press('Enter');
  await expect(shots(page)).toHaveCount(2);
  await expect(remove(2), 'the one after it, now the second').toBeFocused();
  await page.keyboard.press('Enter');
  await expect(remove(1), 'the last one left').toBeFocused();
  await page.keyboard.press('Space');

  await expect(shots(page)).toHaveCount(0);
  await expect(addButton(page), 'none left').toBeFocused();
  await expect(report(page).getByRole('status')).toHaveText('0 av 5 skärmbilder');
});

test('five screenshots pass axe, and 320 px wide nothing of the report is past the edge', async () => {
  const page = await reporting();
  await page.getByTestId('report-file').setInputFiles([...files(4), file('Ett ganska långt filnamn som inte har några mellanslag_2026-12-31_kl_10.15.00.png')]);
  await expect(shots(page)).toHaveCount(5);
  await report(page).getByText('Visa allt som skickas').click();
  await checkAccessibility(page, 'bug report');

  await page.setViewportSize({ width: 320, height: 568 });

  const box = page.locator('[data-dialog-box]');
  expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  for (const n of [1, 2, 3, 4, 5]) await report(page).getByRole('button', { name: `Ta bort skärmbild ${n}` }).click({ trial: true });
});
