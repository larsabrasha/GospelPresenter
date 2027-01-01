// A song's translations (spec 02 SONG-R67 to R70, issue 68): the rows on the song's page, the page of a language, a whole
// text pasted in, an original changed since, and that no text is lost when two people write at once or without a network.
import { expect, test, type Page } from '@playwright/test';
import { pro } from '../../../packages/core/test/node/pro-fixture.ts';
import { launch, type Desktop } from './apps.ts';
import { backToSong, checkAccessibility, openAdmin, pair, setUpHost, typePastLimit } from './flows.ts';
import { push } from './timing.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
});

const PARTS = [
  ['P1', 'Verse 1', 'Båten ligger still\nvid den gamla bron'],
  ['P2', 'Chorus', 'Ro mot ljuset'],
  ['P3', 'Verse 2', 'Dimman lättar nu'],
] as const;

/** Lilla Kyrkan's computer with the song "Båten", three parts, and `languages` to translate to, which no page chooses yet. */
async function withSong(languages: string[]): Promise<Page> {
  host = await launch();
  await setUpHost(host);
  await push(
    host.page,
    [
      { name: 'createSong', args: { id: 'S', name: 'Båten' } },
      ...PARTS.map(([id, labelText, content]) => ({ name: 'addSongPart', args: { id, songId: 'S', labelText, content } })),
      ...languages.map((lang) => ({ name: 'addTranslationLanguage', args: { lang } })),
    ],
    'translations-seed',
  );
  await openSong(host.page);
  return host.page;
}

async function openSong(page: Page) {
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Båten' }).click();
  await expect(page.getByLabel('Delar 3', { exact: true })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByTestId('translation-row').filter({ hasText: name });
const field = (page: Page, part: string, lang = 'ukrainska') => page.getByRole('textbox', { name: `${part}, ${lang}`, exact: true });
/** A part of the page of a language, with its state and what there is to do with it. */
const partOf = (page: Page, id: string) => page.locator(`[data-translation-of="${id}"]`);
const saved = (page: Page) => expect(page.getByTestId('saved')).toBeVisible();

async function openLanguage(page: Page, name = 'Ukrainska') {
  await row(page, name).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

/** Writes a part's translation and waits until it is stored. */
async function write(page: Page, part: string, text: string) {
  await field(page, part).fill(text);
  await field(page, part).blur();
  await saved(page);
}

/** A second computer of Anna's, on the page of the song's Ukrainian too. */
async function secondOnThePage(page: Page): Promise<Page> {
  second = await launch({ server: host!.base });
  await pair(page, second.page, 'Andra datorn');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  for (const p of [page, second.page]) {
    await openSong(p);
    await openLanguage(p);
  }
  return second.page;
}

/** Restores the song's newest version, and gives the question asked first. */
async function restoreNewest(page: Page): Promise<string> {
  await page.getByRole('link', { name: 'Historik' }).click();
  await page.getByTestId('version').first().click();
  await page.getByRole('button', { name: 'Återställ version' }).click();
  const dialog = page.getByRole('dialog', { name: 'Återställ version' });
  const question = (await dialog.textContent())!;
  await dialog.getByRole('button', { name: 'Återställ', exact: true }).click();
  await expect(page.getByLabel('Delar 1', { exact: true })).toBeVisible();
  return question;
}

test('a song has no translations on its page while no language is chosen', async () => {
  const page = await withSong([]);

  await expect(page.getByRole('link', { name: 'Historik' })).toBeVisible();
  await expect(page.getByTestId('translation-row')).toHaveCount(0);
});

test('a song is translated part by part beside its original, and its row says how far it is', async () => {
  const page = await withSong(['uk', 'ar']);
  await expect(page.getByTestId('translation-row')).toHaveText([/Ukrainska.*Ingen/, /Arabiska.*Ingen/]);

  await openLanguage(page);
  await expect(partOf(page, 'P1')).toContainText('vid den gamla bron');
  await expect(partOf(page, 'P1')).toContainText('Saknas');
  await write(page, 'Verse 1', 'Човен стоїть\nбіля мосту');
  await expect(partOf(page, 'P1')).not.toContainText('Saknas');
  await backToSong(page);
  await expect(row(page, 'Ukrainska')).toContainText('1 av 3 delar');

  await openLanguage(page);
  await expect(field(page, 'Verse 1')).toHaveValue('Човен стоїть\nбіля мосту');
  await write(page, 'Chorus', 'До світла');
  await write(page, 'Verse 2', 'Туман зникає');
  await backToSong(page);
  await expect(row(page, 'Ukrainska')).toContainText('Klar');
  await expect(row(page, 'Arabiska')).toContainText('Ingen');
});

test('a changed original is to be looked over until "Översättningen stämmer" is pressed; a change of the text does not do', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await write(page, 'Chorus', 'До світла');
  await backToSong(page);
  await page.getByLabel('Delar 2', { exact: true }).fill('Ro mot stranden');
  await page.getByLabel('Delar 2', { exact: true }).blur();
  await expect(row(page, 'Ukrainska')).toContainText('Behöver ses över');

  await openLanguage(page);
  const chorus = partOf(page, 'P2');
  await expect(chorus).toContainText('Originalet har ändrats.');
  await expect(chorus).toContainText('Förut stod det: ”Ro mot ljuset”');
  await write(page, 'Chorus', 'До берега');
  await expect(chorus).toContainText('Behöver ses över');
  await chorus.getByRole('button', { name: 'Översättningen stämmer: Chorus' }).click();

  await expect(chorus).not.toContainText('Behöver ses över');
  await expect(chorus).toBeFocused();
  await expect(field(page, 'Chorus')).toHaveValue('До берега');
  await backToSong(page);
  await expect(row(page, 'Ukrainska')).toContainText('1 av 3 delar');
});

test('a whole text pasted in is divided at its blank lines, and says when it has too few or too many paragraphs', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await page.getByRole('button', { name: 'Klistra in hela texten' }).click();
  const dialog = page.getByRole('dialog', { name: 'Klistra in hela texten' });
  const text = dialog.getByRole('textbox', { name: 'Hela texten' });
  const use = dialog.getByRole('button', { name: 'Använd texten' });
  await expect(use).toBeDisabled();

  await text.fill('один\n\nдва\n\nтри\n\nчотири');
  await expect(dialog.getByRole('status')).toHaveText('Texten har 4 stycken, sången har 3 delar. Stycke 4 tas inte med.');
  await text.fill('один\nрядок\n\nдва');
  await expect(dialog.getByRole('status')).toHaveText('Texten har 2 stycken, sången har 3 delar. Verse 2 ändras inte.');
  await expect(dialog.getByTestId('pasted-part').nth(1)).toContainText('два');
  await use.click();

  await expect(dialog).toHaveCount(0);
  await expect(field(page, 'Verse 1')).toHaveValue('один\nрядок');
  await expect(field(page, 'Chorus')).toHaveValue('два');
  await expect(partOf(page, 'P3')).toContainText('Saknas');
});

test('a part removed while a text is pasted in stops it: nothing is saved, it says so, and the text stays to be used for the rest', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await page.getByRole('button', { name: 'Klistra in hela texten' }).click();
  const dialog = page.getByRole('dialog', { name: 'Klistra in hela texten' });
  const text = dialog.getByRole('textbox', { name: 'Hela texten' });
  await text.fill('один\n\nдва\n\nтри');
  await push(page, [{ name: 'removeSongPart', args: { id: 'P2' } }], 'translations-removed');
  await expect(partOf(page, 'P2')).toHaveCount(0);
  await expect(dialog.getByTestId('pasted-part')).toHaveCount(3);

  await dialog.getByRole('button', { name: 'Använd texten' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('Chorus finns inte längre i sången. Inget är sparat. Texten är nu delad på de delar som finns kvar.');
  await expect(dialog.getByTestId('pasted-part')).toHaveCount(2);
  await expect(text).toHaveValue('один\n\nдва\n\nтри');
  await expect(partOf(page, 'P1')).toContainText('Saknas');
  await text.fill('один\n\nтри');
  await dialog.getByRole('button', { name: 'Använd texten' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(field(page, 'Verse 1')).toHaveValue('один');
  await expect(field(page, 'Verse 2')).toHaveValue('три');
});

test("a song's two Chorus are told apart by their place for a screen reader", async () => {
  const page = await withSong(['uk']);
  await push(page, [{ name: 'addSongPart', args: { id: 'P4', songId: 'S', labelText: 'Chorus', content: 'Ro hem igen' } }], 'translations-chorus');
  await openLanguage(page);

  await expect(field(page, 'Chorus (del 2)')).toBeVisible();
  await expect(field(page, 'Chorus (del 4)')).toBeVisible();
  await expect(field(page, 'Verse 1')).toBeVisible();
});

test('"Ersätt texten" right after a text was written leaves it in the history, and a restore says that the translations go back', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await write(page, 'Verse 1', 'Щойно написано');
  await page.getByRole('button', { name: 'Klistra in hela texten' }).click();
  await page.getByRole('textbox', { name: 'Hela texten' }).fill('один\n\nдва\n\nтри');
  await page.getByRole('button', { name: 'Ersätt texten' }).click();
  await expect(field(page, 'Verse 1')).toHaveValue('один');
  await backToSong(page);

  const question = await restoreNewest(page);

  expect(question).toContain('Översättningarna går också tillbaka, och de som har tillkommit sedan dess tas bort.');
  await expect(row(page, 'Ukrainska')).toContainText('1 av 3 delar');
  await openLanguage(page);
  await expect(field(page, 'Verse 1')).toHaveValue('Щойно написано');
});

test('a part with translations says that they go with it when it is removed', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await write(page, 'Verse 1', 'Човен');
  await backToSong(page);

  await page.getByRole('button', { name: 'Fler val för Verse 1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Ta bort del' }).click();

  await expect(page.getByRole('dialog').last()).toContainText('Vill du ta bort Verse 1? Översättningarna av delen tas också bort.');
});

test('an import of a song by the same name says that its translations go if it is replaced', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await write(page, 'Verse 1', 'Човен');
  await openAdmin(page, 'Sånger');
  const file = pro({ name: 'Båten', groups: [{ id: 'v', name: 'Verse 1', slides: ['En annan text'] }] });

  await page.getByTestId('pro-file').setInputFiles([{ name: 'Båten.pro', mimeType: 'application/octet-stream', buffer: Buffer.from(file) }]);

  await expect(page.getByRole('dialog', { name: 'Dubbletter hittades' })).toContainText('Ersätts en sång försvinner dess översättningar. De finns kvar i sångens historik.');
});

test('a text too long for a part stays in its field, unsaved, and says so until it is shorter', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  const long = 'ї'.repeat(5001);

  await typePastLimit(field(page, 'Chorus'), long);
  const problem = partOf(page, 'P2').getByRole('alert');
  await expect(problem).toContainText('Texten är för lång och är inte sparad.');
  await field(page, 'Chorus').focus();
  await field(page, 'Chorus').blur();
  await expect(field(page, 'Chorus')).toHaveValue(long);
  await expect(problem).toBeVisible();

  await write(page, 'Chorus', 'До світла');
  await expect(problem).toHaveCount(0);
});

test('a translation changed elsewhere while I type in it warns me, and neither text is written over the other until I choose', async () => {
  const mine = await withSong(['uk']);
  const theirs = await secondOnThePage(mine);
  const myChorus = field(mine, 'Chorus');
  await myChorus.click();
  await mine.keyboard.type('Моє');
  await expect(field(theirs, 'Chorus')).toHaveValue('Моє', { timeout: 5_000 });

  await write(theirs, 'Chorus', 'Їхнє');
  const warning = partOf(mine, 'P2').getByRole('alert').filter({ hasText: 'Någon annan ändrade den här texten medan du skrev.' });
  await expect(warning.getByTestId('clash-theirs')).toHaveText('Їхнє', { timeout: 5_000 });
  await expect(myChorus).toHaveValue('Моє');
  await expect(field(theirs, 'Chorus')).toHaveValue('Їхнє');
  await warning.getByRole('button', { name: 'Behåll min text' }).click();

  await expect(field(theirs, 'Chorus')).toHaveValue('Моє', { timeout: 5_000 });
});

test('"Behåll min text" stores my text also when the other has emptied the field, and when they wrote my text back to what it was', async () => {
  const mine = await withSong(['uk']);
  const theirs = await secondOnThePage(mine);
  const myChorus = field(mine, 'Chorus');
  const keep = partOf(mine, 'P2').getByRole('button', { name: 'Behåll min text' });
  /** Types on in my field, and waits until the other computer has the whole text. */
  const typeOn = async (letters: string, whole: string) => {
    await mine.keyboard.type(letters);
    await expect(field(theirs, 'Chorus')).toHaveValue(whole, { timeout: 5_000 });
  };
  /** They change the text and leave the field: still in it, they would be warned of mine in their turn. */
  const theyWrite = async (text: string) => {
    await field(theirs, 'Chorus').fill(text);
    await field(theirs, 'Chorus').blur();
  };
  await myChorus.click();
  await typeOn('Моє', 'Моє');

  await theyWrite('');
  await keep.click({ timeout: 5_000 });
  await expect(field(theirs, 'Chorus')).toHaveValue('Моє', { timeout: 5_000 });

  await myChorus.click();
  await mine.keyboard.press('End');
  await typeOn(' світло', 'Моє світло');
  await typeOn(' тут', 'Моє світло тут');
  await theyWrite('Моє світло');
  await keep.click({ timeout: 5_000 });
  await expect(field(theirs, 'Chorus')).toHaveValue('Моє світло тут', { timeout: 5_000 });
  await expect(myChorus).toHaveValue('Моє світло тут');
});

test('of two texts written for the same part without a network, the one written over is in the history', async () => {
  const mine = await withSong(['uk']);
  const theirs = await secondOnThePage(mine);
  await theirs.route('**/api/sync/**', (route) => route.abort());
  await write(theirs, 'Chorus', 'Без мережі');
  const pushed = mine.waitForResponse('**/api/sync/push');
  await write(mine, 'Chorus', 'З мережею');
  await pushed;

  // Their next change, with the network back, sends the one that waited too.
  await theirs.unroute('**/api/sync/**');
  await write(theirs, 'Verse 1', 'Знову з мережею');
  await expect(field(mine, 'Chorus')).toHaveValue('Без мережі', { timeout: 20_000 });
  await backToSong(mine);
  await restoreNewest(mine);

  await openLanguage(mine);
  await expect(field(mine, 'Chorus')).toHaveValue('З мережею');
});

test('the page works by keyboard, on a narrow phone with large text, and with a language written from the right', async () => {
  const page = await withSong(['uk', 'ar']);
  await push(page, [{ name: 'setPartTranslation', args: { partId: 'P2', lang: 'ar', content: 'نحو الضوء', sourceText: 'Ro mot stranden' } }], 'translations-older');
  await expect(row(page, 'Arabiska')).toContainText('Behöver ses över');
  await openLanguage(page, 'Arabiska');
  await page.getByRole('button', { name: 'Klistra in hela texten' }).focus();
  await page.keyboard.press('Tab');
  await expect(field(page, 'Verse 1', 'arabiska')).toBeFocused();
  await page.keyboard.type('القارب ساكن');
  await page.keyboard.press('Tab');
  await expect(field(page, 'Chorus', 'arabiska')).toBeFocused();
  await saved(page);
  expect(await field(page, 'Verse 1', 'arabiska').evaluate((e) => [e.getAttribute('lang'), getComputedStyle(e).direction])).toEqual(['ar', 'rtl']);

  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(partOf(page, 'P2').getByRole('button')).toBeVisible();
  const wider = () => page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.outerHTML.slice(0, 120)));
  await expect.poll(wider).toEqual([]);
});

test('the page of a language and the pasting pass the accessibility check', async () => {
  const page = await withSong(['uk']);
  await openLanguage(page);
  await write(page, 'Chorus', 'До світла');
  await backToSong(page);
  await page.getByLabel('Delar 2', { exact: true }).fill('Ro mot stranden');
  await page.getByLabel('Delar 2', { exact: true }).blur();
  await expect(row(page, 'Ukrainska')).toContainText('Behöver ses över');
  await openLanguage(page);
  await expect(partOf(page, 'P2')).toContainText('Originalet har ändrats.');

  // Without Inställningar's list beside it, which settings.spec.ts checks.
  await checkAccessibility(page, 'song translation', 'main');
  await page.getByRole('button', { name: 'Klistra in hela texten' }).click();
  await page.getByRole('textbox', { name: 'Hela texten' }).fill('один\n\nдва');
  await checkAccessibility(page, 'pasting a translation', 'dialog:not([data-page-dialog])');
});
