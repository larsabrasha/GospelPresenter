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

/** A JPEG as a phone's screenshot of a page full of text, drawn in the page: lines of made-up words, the same each time. */
async function phoneText(page: Page, width: number, height: number): Promise<Buffer> {
  const url = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [w!, h!];
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w!, h!);
      ctx.fillStyle = '#111';
      ctx.font = '40px sans-serif';
      let seed = 1;
      const next = () => (seed = (seed * 48271) % 2147483647);
      for (let y = 60; y < h!; y += 66) ctx.fillText(Array.from({ length: 60 },() => 'abdeghkmnoprstuvåäö   '[next() % 22]).join(''), 12, y);
      return c.toDataURL('image/jpeg', 0.95);
    },
    [width, height],
  );
  return Buffer.from(url.split(',')[1]!, 'base64');
}

/** What the photo says beside its picture: made up, and written out, so it is found in any file it is left in. */
const PLACE = 'GPS 12.345678 N 98.765432 E';

/** The JPEG with an Exif block as a phone's camera writes it, holding `PLACE`. */
function withPlace(jpeg: Buffer): Buffer {
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1]), /* ImageDescription, text */ Buffer.from([0x01, 0x0e, 0, 2, 0, 0, 0, PLACE.length + 1, 0, 0, 0, 26]), Buffer.alloc(4), Buffer.from(`${PLACE}\0`)]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(exif.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, exif, jpeg.subarray(2)]);
}

/** How long large pictures may take to be drawn smaller: about a second for five on a Mac, several each on GitHub's machines. */
const DRAWN_MS = 30_000;

/** A white BMP, 24 bits a point. */
function bmp(width: number, height: number): Buffer {
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height, 0xff);
  out.fill(0, 0, 54);
  out.write('BM');
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  return out;
}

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
    'Anteckning.txt går inte att läsa som en bild, eller är för stor.',
    'Trasig.png går inte att läsa som en bild, eller är för stor.',
    'Stor.png går inte att läsa som en bild, eller är för stor.',
  ]);
  await expect(shots(page)).toHaveCount(2);
  await expect(report(page).getByLabel('Vad hände?')).toHaveValue('Texten ligger kvar');
});

test('a picture of a kind the library does not take is sent when the browser can read it, as an iPhone’s in Safari', async () => {
  const page = await reporting();

  await page.getByTestId('report-file').setInputFiles([file('Bild.bmp', bmp(320, 180), 'image/bmp')]);

  await expect(shots(page)).toHaveCount(2);
  expect((await sources(page))[1]).toMatch(/^data:image\/jpeg;/);
});

test('what a photo says of where it was taken is not sent with it', async () => {
  const page = await reporting();
  await report(page).getByLabel('Vad hände?').fill('Ett foto');
  const photo = withPlace(await phoneText(page, 320, 180));
  expect(photo.includes('Exif')).toBe(true);

  await page.getByTestId('report-file').setInputFiles([file('Foto.jpg', photo, 'image/jpeg')]);
  await expect(shots(page)).toHaveCount(2);

  const sent = (await send(page)).map((url) => Buffer.from(url.split(',')[1]!, 'base64'));
  expect(sent).toHaveLength(2);
  for (const jpeg of sent) expect([jpeg.includes('Exif'), jpeg.includes(PLACE)]).toEqual([false, false]);
});

test('a phone’s screenshot full of text keeps its size alone and beside another, and only what does not fit is made smaller', async () => {
  const page = await reporting();
  const text = await phoneText(page, 1170, 2532);
  const full = (name: string) => file(name, text, 'image/jpeg');
  const widths = () => shots(page).evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth));
  await report(page).getByRole('button', { name: 'Ta bort skärmbild 1' }).click();

  await page.getByTestId('report-file').setInputFiles([full('Ett.jpg')]);
  await expect(shots(page)).toHaveCount(1);
  expect(await widths(), 'alone').toEqual([1170]);
  const [alone] = await sources(page);
  expect(alone!.length, 'more than its share of five').toBeGreaterThan(BUG_REPORT_LIMITS.shot / BUG_REPORT_LIMITS.shots);
  await page.getByTestId('report-file').setInputFiles([full('Två.jpg')]);
  await expect(shots(page)).toHaveCount(2);
  expect(await sources(page), 'beside another').toEqual([alone, alone]);

  await page.getByTestId('report-file').setInputFiles([full('Tre.jpg'), full('Fyra.jpg'), full('Fem.jpg')]);
  await expect(shots(page)).toHaveCount(5, { timeout: DRAWN_MS });
  const five = await sources(page);
  expect(five.join('').length).toBeLessThanOrEqual(BUG_REPORT_LIMITS.shot);
  expect(Math.min(...(await widths())), 'no smaller than it must').toBeGreaterThan(1170 / 2);

  await report(page).getByText('Visa allt som skickas').click();
  expect(await report(page).getByTestId('report-sent-shot').evaluateAll((all) => all.map((i) => (i as HTMLImageElement).src))).toEqual(five);
  await report(page).getByLabel('Vad hände?').fill('Fem med text');
  expect(await send(page)).toEqual(five);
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
  await expect(shots(page)).toHaveCount(5, { timeout: DRAWN_MS });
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
