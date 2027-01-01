// A Bible text in the visitor's language on a public output (spec 04 §6, LIVE-R84): the verses out of their own Bible,
// which language each text says it is in, and that the original is not seen while the verses are on their way. The
// output's socket is played by the test, but for the last one: two free Bibles all the way from their files to a phone.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { bibleId, type PublicSlide, type PublicTranslation, type WatchEvent, type WatchLanguages } from '@gp/core';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addSongs, createPresentation, openAdmin, pickItem, setUpHost } from './flows.ts';
import { bibleZip, SWEDISH_1917, WORLD_ENGLISH } from './free-bibles.ts';
import { push } from './timing.ts';
import { PHONE, SHORT, song, text, visitor } from './watch-visitor.ts';

let host: Desktop;
let browser: Browser;
test.beforeAll(async () => {
  host = await launch();
  browser = await chromium.launch({ args: MUTED });
});
test.afterAll(async () => {
  await browser?.close();
  await host?.app.close();
});

const NAMES = { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet' };
const LANGUAGES: WatchLanguages = { original: 'sv', translated: ['uk', 'ar', 'en'], bibles: ['sv', 'ar', 'en'] };

const verses = (psalm: string[], from: number, to: number) => psalm.slice(from - 1, to).map((t, i) => ({ n: from + i, t }));
const plain = (of: { n: number; t: string }[]) => of.map(({ n, t }) => `${n} ${t}`).join(' ');
const IN_ENGLISH = verses(WORLD_ENGLISH[3]!, 1, 2);
const IN_SWEDISH = verses(SWEDISH_1917[3]!, 2, 3);
/** The same verses as Van Dyck's Arabic Bible has them, in the public domain too. */
const IN_ARABIC = [
  { n: 1, t: 'يَا رَبُّ، مَا أَكْثَرَ مُضَايِقِيَّ! كَثِيرُونَ قَائِمُونَ عَلَيَّ.' },
  { n: 2, t: 'كَثِيرُونَ يَقُولُونَ لِنَفْسِي: «لَيْسَ لَهُ خَلَاصٌ بِإِلَهِهِ». سِلَاهْ.' },
];
const ENGLISH: PublicTranslation = { lang: 'en', text: plain(IN_ENGLISH), verses: IN_ENGLISH, credits: 'Psalms 3:1-2 · WEB' };
const ARABIC: PublicTranslation = { lang: 'ar', text: plain(IN_ARABIC), verses: IN_ARABIC, credits: 'Psalms 3:1-2 · VD' };
const SWEDISH: PublicTranslation = { lang: 'sv', text: plain(IN_SWEDISH), verses: IN_SWEDISH, credits: 'Psaltaren 3:2-3 · SV1917' };

/** Psalm 3's first verses as they are sent at first, in the Swedish Bible; `more`, what comes with them after. */
const psalm = (more: Partial<PublicSlide> = {}, rev = 2): WatchEvent => song(plain(IN_SWEDISH), { kind: 'bible', verses: IN_SWEDISH, credits: SWEDISH.credits, ...more }, rev);
const FOUND: Partial<PublicSlide> = { lang: 'sv', translations: [ENGLISH, ARABIC] };
/** The same out of the English Bible, on the screen of a church whose songs are in Swedish, as the one who added it is; `PLACES`, what the server says of it then. */
const englishPsalm = (more: Partial<PublicSlide> = {}): WatchEvent => song(ENGLISH.text, { kind: 'bible', verses: IN_ENGLISH, credits: 'Psaltaren 3:1-2 · WEB', ...more }, 2);
const PLACES = { sv: 'Psaltaren 3:1-2 · WEB', en: 'Psalms 3:1-2 · WEB' };

/** A phone on which `chosen` was chosen before; `stopped`, one whose clock only goes as the test says. */
async function visit(chosen: string, { languages = LANGUAGES, stopped = false } = {}) {
  const v = await visitor(host, browser, {
    size: PHONE,
    names: { ...NAMES, languages },
    prepare: async (c) => {
      await c.addInitScript((lang) => localStorage.setItem('watch-language', lang), chosen);
      if (stopped) await c.clock.install();
    },
  });
  if (stopped) await v.page.clock.pauseAt((await v.page.evaluate(() => Date.now())) + 1000);
  let told = 0;
  return {
    ...v,
    /** Sends them, and waits until the page has heard them, whether or not anything of them is seen. */
    async tell(...events: WatchEvent[]) {
      const orgName = `Kyrkan ${++told}`;
      for (const e of [...events, { type: 'meta', ...NAMES, orgName, languages } as const]) v.send(e);
      await expect(v.page).toHaveTitle(orgName);
    },
  };
}

const original = (page: Page) => page.getByTestId('watch-original');
const credits = (page: Page) => page.getByTestId('watch-foot').locator('bdi');
/** A text on the page, its numbers joined to their verses. */
const said = (t: string) => t.replaceAll('\u00a0', ' ');
const shown = async (page: Page) => said((await text(page).textContent())!);

/** Each text the page has shown from now on, in order. */
async function watchTexts(page: Page) {
  await text(page).evaluate((el) => {
    const seen = ((window as unknown as { seen: string[] }).seen = [] as string[]);
    new MutationObserver(() => seen.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true });
  });
  return async () => (await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).map(said);
}

test("the verses are the guest's own Bible's, with its numbers, and its place and name below", async () => {
  const { page, send } = await visit('en');

  send(psalm(FOUND));

  await expect(text(page)).toHaveText(ENGLISH.text);
  await expect(text(page).locator('sup.verse-number')).toHaveText(['1', '2']);
  await expect(text(page)).toHaveAttribute('lang', 'en');
  await expect(credits(page)).toHaveText('Psalms 3:1-2 · WEB');
  await expect(credits(page)).toHaveAttribute('lang', 'en');
  await expect(original(page)).toBeHidden();
});

test('in Arabic they are read from the right, and the place, in English, stands at the right', async () => {
  const { page, send } = await visit('ar');

  send(psalm(FOUND));

  await expect(text(page)).toHaveText(ARABIC.text);
  await expect(text(page)).toHaveAttribute('lang', 'ar');
  await expect(text(page)).toHaveCSS('direction', 'rtl');
  await expect(credits(page)).toHaveAttribute('lang', 'en');
  expect((await credits(page).boundingBox())!.x).toBeGreaterThan(PHONE.width / 2);
});

test('without them in the language the whole slide is the original, which the button says', async () => {
  const { page, send } = await visit('uk');

  send(psalm(FOUND));

  await expect(text(page)).toHaveText(SWEDISH.text);
  await expect(text(page)).toHaveAttribute('lang', 'sv');
  await expect(credits(page)).toHaveText('Psaltaren 3:2-3 · SV1917');
  await original(page).click();
  await expect(page.getByTestId('watch-original-why')).toBeVisible();
});

for (const [who, chosen, more, expected, button] of [
  ['is said to be English to one who reads Ukrainian', 'uk', { lang: 'en', places: PLACES }, ENGLISH, true],
  ['is what one who reads English reads, its place in English, without the button', 'en', { lang: 'en', places: PLACES }, ENGLISH, false],
  ['is in Swedish for one who reads Swedish, where there is a Bible for it', 'sv', { lang: 'en', places: PLACES, translations: [SWEDISH] }, SWEDISH, false],
  ['is in Swedish for one who reads Swedish, though its file does not say that it is English', 'sv', { places: PLACES, translations: [SWEDISH] }, SWEDISH, false],
] as const) {
  test(`an English Bible text in a church that sings in Swedish ${who}`, async () => {
    const { page, send } = await visit(chosen);

    send(englishPsalm(more as Partial<PublicSlide>));

    await expect(text(page)).toHaveText(expected.text);
    await expect(text(page)).toHaveAttribute('lang', expected.lang);
    await expect(credits(page)).toHaveText(expected.credits!);
    await expect(credits(page)).toHaveAttribute('lang', expected.lang);
    await expect(original(page)).toBeVisible({ visible: button });
  });
}

test('the original is never seen where the verses come in time, and a screen reader hears them once', async () => {
  const { page, tell } = await visit('en', { stopped: true });
  await tell(song(SHORT));
  const texts = await watchTexts(page);

  await tell(psalm());
  await page.clock.runFor(149);
  expect(await shown(page)).toBe(SHORT); // what was there stays meanwhile
  await tell(psalm(FOUND));
  await page.clock.runFor(1000);

  expect(await texts()).toEqual([ENGLISH.text]);
});

test('the original is shown after 150 ms where they have not come, and the verses when they do', async () => {
  const { page, tell } = await visit('en', { stopped: true });
  await tell(song(SHORT));

  await tell(psalm());
  await page.clock.runFor(150);
  await expect(text(page)).toHaveText(SWEDISH.text);
  await expect(original(page)).toBeVisible();
  await tell(psalm(FOUND));

  await expect(text(page)).toHaveText(ENGLISH.text);
  await expect(original(page)).toBeHidden();
});

test('slides changed quickly do not put the 150 ms off', async () => {
  const { page, tell } = await visit('en', { stopped: true });
  await tell(song(SHORT));

  await tell(psalm());
  await page.clock.runFor(100);
  await tell(englishPsalm());
  expect(await shown(page)).toBe(SHORT);
  await page.clock.runFor(50);

  await expect(text(page)).toHaveText(ENGLISH.text); // the newest of them, as it came
});

for (const [what, next, then] of [
  ['a song', song(SHORT, {}, 3), SHORT],
  ['a slide that has its verses already', psalm(FOUND, 3), ENGLISH.text],
  ['a slide with none to come', psalm({ lang: 'sv' }, 3), SWEDISH.text],
  ['black', { type: 'idle' }, 'The text appears here when it is on'],
] as [string, WatchEvent, string][]) {
  test(`${what} is shown at once, also while the verses of the slide before are waited for`, async () => {
    const { page, tell } = await visit('en', { stopped: true });
    await tell(song('Före', {}, 1), psalm());

    await tell(next);

    expect(await shown(page)).toContain(then);
    await page.clock.runFor(1000);
    expect(await shown(page)).toContain(then);
  });
}

for (const [who, chosen, languages] of [
  ['from a server that does not say there are Bibles', 'en', { original: 'sv', translated: ['en'] }],
  ['to one whose language has no Bible', 'uk', LANGUAGES],
] as [string, string, WatchLanguages][]) {
  test(`a Bible text is shown at once as it came ${who}`, async () => {
    const { page, tell } = await visit(chosen, { languages, stopped: true });

    await tell(psalm());

    expect(await shown(page)).toBe(SWEDISH.text);
    await expect(original(page)).toBeVisible();
  });
}

/** What no page writes yet: the Bible read in each language, in the host's own database. */
function chooseBibles(dataDir: string, bibles: Record<string, string>) {
  const server = join(dataDir, 'server');
  const db = new DatabaseSync(join(server, readdirSync(server).find((f) => /^org-.*\.sqlite$/.test(f))!));
  db.exec('PRAGMA busy_timeout = 5000'); // the server may be writing to it
  db.prepare(`INSERT INTO org_settings (id, value) VALUES ('watchBibles', ?)`).run(JSON.stringify(bibles));
  db.close();
}

test('a guest chooses a language once and reads both the song and the Bible text in it', async () => {
  const church = await launch();
  const phone = await browser.newPage({ locale: 'sv-SE', viewport: PHONE });
  try {
    const page = church.page;
    await setUpHost(church);
    await push(
      page,
      [
        { name: 'createDisplay', args: { id: 'D1', name: 'Kyrkkaffet', code: 'abcdefg', kind: 'public' } },
        { name: 'addTranslationLanguage', args: { lang: 'en' } },
        { name: 'createSong', args: { id: 'S1', name: 'Lyktorna' } },
        { name: 'addSongPart', args: { id: 'P1', songId: 'S1', labelText: null, content: 'Lyktorna tänds i byn' } },
        { name: 'setPartTranslation', args: { partId: 'P1', lang: 'en', content: 'The lanterns are lit', sourceText: 'Lyktorna tänds i byn' } },
      ],
      'e2e-bibles',
    );
    await openAdmin(page, 'Biblar');
    for (const [name, abbreviation, iso, psalms] of [
      ['Svenska 1917', 'SV1917', 'swe', SWEDISH_1917],
      ['World English Bible', 'WEB', 'eng', WORLD_ENGLISH],
    ] as const) {
      await page.getByTestId('bible-file').setInputFiles({ name: 'bible.zip', mimeType: 'application/zip', buffer: bibleZip(name, abbreviation, iso, psalms) });
      await expect(page.getByTestId('bible-import-message')).toContainText(`Importerade ${name}`);
    }
    chooseBibles(church.dataDir, { en: bibleId('WEB') });
    await createPresentation(page, 'Söndag');
    await addSongs(page, ['Lyktorna']);
    await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Bibeltext', exact: true }).click();
    const picker = page.getByRole('dialog', { name: 'Lägg till' });
    // Both Bibles have the psalm: the passage is to be the Swedish one's.
    await picker.getByLabel('Översättning').selectOption({ label: 'Svenska 1917' });
    await picker.getByLabel(/^Sök bok, kapitel och vers/).fill('Ps 3:2-7');
    await picker.getByRole('button', { name: 'Lägg till Psaltaren 3:2-7' }).click();
    await picker.getByRole('button', { name: 'Stäng' }).click();
    await page.getByRole('button', { name: 'Starta presentation' }).click();
    await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrkkaffet').check();

    await phone.goto(`${church.base}/watch/abcdefg`);
    await phone.getByTestId('watch-language').click();
    await phone.getByRole('radio', { name: 'English' }).click();
    await pickItem(page, 'Lyktorna');
    await page.getByRole('button', { name: 'Lyktorna 1' }).click();
    await expect(text(phone)).toHaveText('The lanterns are lit');
    await pickItem(page, 'Psaltaren 3:2-7');
    await page.getByRole('button', { name: 'Psaltaren 3:2-7 1' }).click();
    await expect(text(phone)).toContainText('1 LORD, how my adversaries have increased!');
    await expect(credits(phone)).toHaveText(/^Psalms 3:1-\d · WEB$/);
    await expect(original(phone)).toBeHidden();
    await page.keyboard.press('PageDown');

    await expect(text(phone)).toContainText('I will not be afraid of tens of thousands of people');
    await expect(credits(phone)).toHaveText(/^Psalms 3:\d-6 · WEB$/);
  } finally {
    await phone.close();
    await church.app.close();
  }
});
