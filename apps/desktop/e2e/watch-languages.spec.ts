// A public output in the visitor's language (spec 04 §6, LIVE-R80 to R82): the choice, the song in it, and "Visar
// originalet" where there is no translation. The page is the host's own; the output's socket is played by the test. The
// whole way, from a song's translation to the phone, is watch.spec.ts. Every song and translation is made up.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import type { PublicSlide, WatchEvent, WatchLanguages } from '@gp/core';
import { type Desktop, launch, MUTED } from './apps.ts';
import { checkAccessibility } from './flows.ts';
import { area, LONG, PHONE, seen, SHORT, song, text, visitor } from './watch-visitor.ts';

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

const LANGUAGES: WatchLanguages = { original: 'sv', translated: ['uk', 'am', 'ar', 'en'] };
const UK = 'Світло прокидається над містом\nі ми збираємось тут знову\nКожен ранок несе обіцянку\nпро майбутнє і про друга';
const AM = 'ብርሃን በከተማው ላይ ይነቃል\nእኛም እንደገና እዚህ እንሰበሰባለን';
const AR = 'الضوء يستيقظ فوق المدينة\nونحن نجتمع هنا من جديد';
const ALL = [
  { lang: 'uk', text: UK },
  { lang: 'am', text: AM },
  { lang: 'ar', text: AR },
];
const LYING = { width: 844, height: 390 };
const SMALL = { width: 320, height: 568 };

/** A phone in Ukrainian unless said otherwise; `chosen`, what was chosen on it before. */
const visit = ({ locale = 'uk-UA', size = PHONE, translates = true, chosen = null as string | null } = {}) =>
  visitor(host, browser, {
    size,
    locale,
    names: { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet', ...(translates && { languages: LANGUAGES }) },
    prepare: async (c) => chosen && (await c.addInitScript((lang) => localStorage.getItem('watch-language') ?? localStorage.setItem('watch-language', lang), chosen)),
  });

const list = (page: Page) => page.getByRole('radiogroup');
const language = (page: Page) => page.getByTestId('watch-language');
const original = (page: Page) => page.getByTestId('watch-original');
const why = (page: Page) => page.getByTestId('watch-original-why');
const foot = (page: Page) => page.getByTestId('watch-foot');
const aa = (page: Page) => page.getByRole('button', { name: /^Text size/ });
const box = async (of: ReturnType<Page['locator']>) => (await of.boundingBox())!;

test('the languages are there before the first slide, each by its own name, and the one chosen is kept', async () => {
  const { page, context } = await visit({ locale: 'pl-PL' });
  await expect(list(page).getByRole('radio')).toHaveText(['Svenska', 'Українська', 'አማርኛ', 'العربية', 'English']);
  await expect(list(page).getByRole('radio', { name: 'Svenska' })).toBeChecked(); // Polish is not there: the original

  await list(page).getByRole('radio', { name: 'Українська' }).click();
  await expect(list(page)).toHaveCount(0);
  await expect(language(page)).toHaveAccessibleName('Choose language: Українська');
  const again = await context.newPage();
  await again.goto(page.url());

  await expect(language(again)).toHaveAccessibleName('Choose language: Українська');
  await expect(list(again)).toHaveCount(0);
});

test("the song is in the phone's language from the start, and says which it is in", async () => {
  const { page, send } = await visit();

  send(song(SHORT, { translations: ALL }));

  await expect(text(page)).toHaveText(UK);
  await expect(text(page)).toHaveAttribute('lang', 'uk');
  await expect(list(page).getByRole('radio', { name: 'Українська' })).toBeChecked();
  await expect(original(page)).toBeHidden();
});

test('a language chosen before that this church does not have waits, and the phone’s own is used', async () => {
  const { page, send } = await visit({ chosen: 'fi' });

  send(song(SHORT, { translations: ALL }));

  await expect(text(page)).toHaveText(UK);
  expect(await page.evaluate(() => localStorage.getItem('watch-language'))).toBe('fi');
});

test('without a translation the original is shown, and a press on the button says why', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);
  await expect(text(page)).toHaveAttribute('lang', 'sv');
  await expect(original(page)).toHaveText('Showing original');
  await expect(why(page)).toHaveCount(0);

  await original(page).click();
  await expect(why(page)).toHaveText('There is no translation to show right now. You see the text in the language it is written in.');
  await expect(original(page)).toHaveAttribute('aria-expanded', 'true');

  await original(page).click();
  await expect(why(page)).toHaveCount(0);
});

for (const [how, close] of [
  ['a press beside it', (page: Page) => area(page).click({ position: { x: 20, y: 20 } })],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`the explanation is closed by ${how}`, async () => {
    const { page, send } = await visit({ chosen: 'uk' });
    send(song(SHORT));
    await original(page).click();
    await expect(why(page)).toBeVisible();

    await close(page);

    await expect(why(page)).toHaveCount(0);
    await expect(original(page)).toBeVisible();
  });
}

test('the explanation is closed by another slide, and is not there when the first comes back', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT));
  await original(page).click();
  await expect(why(page)).toBeVisible();

  send(song(LONG));
  await expect(text(page)).toHaveText(LONG);
  await expect(why(page)).toHaveCount(0);
  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);

  await expect(original(page)).toBeVisible();
  await expect(why(page)).toHaveCount(0);
});

test('the explanation stays when the slide is told again, and is closed by the same chorus once more', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, {}, 4));
  await original(page).click();
  await expect(why(page)).toBeVisible();

  send(song(SHORT, { credits: 'Musik: Bertil Påhittad' }, 4));
  await expect(foot(page)).toContainText('Bertil');
  await expect(why(page)).toBeVisible();
  send(song(SHORT, { credits: 'Musik: Bertil Påhittad' }, 5));

  await expect(why(page)).toHaveCount(0);
  await expect(original(page)).toBeVisible();
});

for (const [name, size, height] of [
  ['standing', PHONE, 120],
  ['lying down', LYING, 52],
] as const) {
  test(`the foot is ${height} high and its buttons stand still with a translation and without, ${name}`, async () => {
    const { page, send } = await visit({ size, chosen: 'uk' });
    send(song(SHORT));
    await expect(original(page)).toBeVisible();
    const without = [await box(foot(page)), await box(language(page)), await box(aa(page))];

    send(song(SHORT, { translations: ALL }));
    await expect(text(page)).toHaveText(UK);

    await expect(original(page)).toBeHidden();
    expect([await box(foot(page)), await box(language(page)), await box(aa(page))]).toEqual(without);
    expect(without[0]!.height).toBe(height);
  });
}

test('lying down the button is on the row of the language, in the middle of the page', async () => {
  const { page, send } = await visit({ size: LYING, chosen: 'uk' });
  send(song(SHORT));

  const [button, other, credits, size] = [await box(original(page)), await box(language(page)), await box(page.getByText('Text: Anna Exempel')), await box(aa(page))];

  expect(button.y).toBe(other.y);
  expect(other.x - (size.x + size.width)).toBeCloseTo(8, 0); // Aa beside the language, at the right
  expect(Math.abs(button.x + button.width / 2 - LYING.width / 2)).toBeLessThan(1);
  expect(credits.x + credits.width).toBeLessThanOrEqual(button.x);
});

test('lying down the list opens under the row, whose credits and button stand as they stood', async () => {
  const { page, send } = await visit({ size: LYING, chosen: 'uk' });
  send(song(SHORT));
  const credits = page.getByText('Text: Anna Exempel');
  const sideways = async () => [await box(original(page)), await box(credits)].map(({ x, width }) => ({ x, width }));
  const closed = await sideways();

  await language(page).click();
  await expect(list(page)).toBeVisible();

  expect(await sideways()).toEqual(closed);
  expect((await box(list(page))).y).toBeGreaterThan((await box(original(page))).y);
});

test('eight lines are seen whole on a phone lying down, with the button too', async () => {
  const { page, send } = await visit({ size: { width: 844, height: 340 }, chosen: 'uk' });

  send(song(LONG));
  await expect(original(page)).toBeVisible();

  expect(await seen(page)).toEqual({ above: false, below: false, beside: false, sideways: false });
});

const slides: [what: string, over: Partial<PublicSlide>, shown: boolean][] = [
  ['a Bible text', { kind: 'bible', text: '', verses: [{ n: 1, t: 'Första versen.' }] }, true],
  ['an overlay on its own', { text: '', credits: null, overlay: 'Välkommen' }, false],
];
for (const [what, over, shown] of slides) {
  test(`${shown ? 'says' : 'does not say'} that it is the original for ${what}`, async () => {
    const { page, send } = await visit({ chosen: 'uk' });

    send(song('', over));
    await expect(page.getByTestId('watch-slide')).toBeVisible();

    await expect(language(page)).toBeVisible();
    await expect(original(page)).toBeVisible({ visible: shown });
  });
}

for (const locale of ['sv-SE', 'uk-UA', 'pl-PL']) {
  const open = locale !== 'sv-SE';
  test(`at the first visit the list is ${open ? 'open' : "closed, and the globe opens it, for a phone in the songs' language"} (${locale})`, async () => {
    const { page } = await visit({ locale });
    await expect(list(page)).toHaveCount(open ? 1 : 0);
    await expect(language(page)).toHaveCount(open ? 0 : 1);

    if (!open) await language(page).click();

    await expect(list(page)).toBeVisible();
  });
}

const PICTURE = song('', { kind: 'media', credits: null, image: 'a'.repeat(64) });
const shows: [what: string, slides: WatchEvent[]][] = [
  ['before the first slide', []],
  ['on a song that is translated', [song(SHORT, { translations: ALL })]],
  ['on a song without a translation', [song(SHORT)]],
  ['on a Bible text', [song('', { kind: 'bible', verses: [{ n: 1, t: 'Första versen.' }] })]],
  ['on an overlay on its own', [song('', { credits: null, overlay: 'Välkommen' })]],
  ['on a picture or a video’s still', [PICTURE]],
  ['while it is black', [song(SHORT), { type: 'idle' }]],
];
for (const [what, slides] of shows) {
  test(`the language can be changed again after it was chosen and the page opened anew, ${what}`, async () => {
    const { page, drop } = await visit({ locale: 'sv-SE', chosen: 'uk' });
    await drop(slides); // and so is every page opened from here on told of them
    await page.reload();
    await expect(page.getByTestId(slides.length && slides.at(-1)!.type === 'slide' ? 'watch-slide' : 'watch-waiting')).toBeVisible();
    await expect(language(page)).toHaveAccessibleName('Choose language: Українська');
    expect(await misplaced(page)).toEqual([]);

    await language(page).click();
    await list(page).getByRole('radio', { name: 'አማርኛ' }).click();

    await expect(language(page)).toHaveAccessibleName('Choose language: አማርኛ');
  });
}

test('a picture stands whole above the language, which is alone in the foot', async () => {
  const { page, send } = await visit({ chosen: 'uk' });

  send(PICTURE);
  await expect(page.getByTestId('watch-image')).toBeVisible();

  const [picture, below] = [await box(page.getByTestId('watch-image')), await box(foot(page))];
  expect([picture.height + below.height, below.y]).toEqual([PHONE.height, picture.y + picture.height]);
  await expect(page.getByRole('button')).toHaveCount(1);
});

for (const [who, visitAs] of [
  ['one who has chosen the original', { chosen: 'sv' }],
  ['one whose language is not there', { locale: 'pl-PL' }],
] as const) {
  test(`${who} reads it without the button`, async () => {
    const { page, send } = await visit(visitAs);

    send(song(SHORT, { translations: ALL }));
    await expect(text(page)).toHaveText(SHORT);

    await expect(original(page)).toBeHidden();
  });
}

test('the language is changed without a network', async () => {
  const { page, context, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(UK);

  await context.setOffline(true);
  await language(page).click();
  await list(page).getByRole('radio', { name: 'አማርኛ' }).click();

  await expect(text(page)).toHaveText(AM);
});

test('a church that takes its languages away while the page is open has the page it had without', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(UK);

  send({ type: 'meta', orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet' });

  await expect(text(page)).toHaveText(SHORT);
  await expect(foot(page)).toHaveCount(0);
});

test('without languages the page has nothing of them, whatever was chosen on the phone', async () => {
  const { page, send } = await visit({ translates: false, chosen: 'uk' });
  const attributes = () => page.locator('#root').evaluate((el) => [...el.querySelectorAll('[lang], [dir]')].map((e) => e.outerHTML.slice(0, 80)));
  await expect(page.getByRole('button')).toHaveCount(0);
  const waiting = await attributes();

  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(SHORT);

  await expect(page.getByRole('button')).toHaveCount(1); // Aa
  expect([waiting, await attributes()]).toEqual([[], []]);
  send(PICTURE);
  await expect(page.getByTestId('watch-image')).toBeVisible();
  expect((await box(page.getByTestId('watch-image'))).height).toBe(PHONE.height); // no foot
});

test('a translation is shown as text, never as HTML', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  const html = '<img src=x onerror="document.title=\'broken in\'"><b>Світло</b>';

  send(song(SHORT, { translations: [{ lang: 'uk', text: html }] }));

  await expect(text(page)).toHaveText(html);
  await expect(text(page).locator('img, b')).toHaveCount(0);
  await expect(page).toHaveTitle('Björkbackens församling');
});

test('Ukrainian and Amharic letters are drawn, not the box of a missing one', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(UK);

  const same = await text(page).evaluate((el, letters) => {
    const { fontFamily, fontWeight } = getComputedStyle(el);
    const drawn = (letter: string) => {
      const ctx = Object.assign(document.createElement('canvas'), { width: 80, height: 80 }).getContext('2d')!;
      ctx.font = `${fontWeight} 48px ${fontFamily}`;
      ctx.fillText(letter, 10, 60);
      return ctx.getImageData(0, 0, 80, 80).data.join();
    };
    const missing = new Set(['\u{378}', '\u{10FFFE}', ' '].map(drawn)); // no letters, and never will be
    return letters.filter((l) => missing.has(drawn(l)));
  }, [...new Set((UK + AM).replaceAll(/\s/g, ''))]);

  expect(same).toEqual([]);
});

test('Arabic is read from the right, and the page with it; a Swedish song in it from the left', async () => {
  const { page, send } = await visit({ locale: 'ar-EG', chosen: 'ar' });
  const ownWay = () => text(page).evaluate((el) => getComputedStyle(el).direction);

  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(AR);
  const arabic = await ownWay();
  const [button, credits] = [await box(language(page)), await box(page.getByText('Text: Anna Exempel'))];
  send(song(LONG));
  await expect(text(page)).toHaveText(LONG);

  expect([arabic, await ownWay()]).toEqual(['rtl', 'ltr']);
  expect(button.x + button.width / 2).toBeLessThan(PHONE.width / 2);
  expect(credits.x).toBeGreaterThan(button.x + button.width);
});

test('an Arabic translation that begins with a Latin word is read from the right', async () => {
  const { page, send } = await visit({ locale: 'ar-EG', chosen: 'ar' });
  const mixed = `Halleluja!\n${AR}`;

  send(song(SHORT, { translations: [{ lang: 'ar', text: mixed }] }));
  await expect(text(page)).toHaveText(mixed);

  expect(await text(page).evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
});

test('the keyboard opens the list, goes through it and closes it, the focus with it', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, { translations: ALL }));
  await language(page).focus();

  await page.keyboard.press('Enter');
  await expect(list(page).getByRole('radio', { name: 'Українська' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(list(page).getByRole('radio', { name: 'አማርኛ' })).toBeFocused();
  await expect(text(page)).toHaveText(AM); // chosen as it is reached, as radio buttons are
  await page.keyboard.press('Escape');

  await expect(list(page)).toHaveCount(0);
  await expect(language(page)).toBeFocused();
});

test('the focus goes to the language when a translation takes the button away', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT));
  await original(page).focus();

  send(song(LONG, { translations: ALL }));
  await expect(text(page)).toHaveText(UK);

  await expect(language(page)).toBeFocused();
});

test('a screen reader hears the song once in the new language, and the explanation when it is opened', async () => {
  const { page, send } = await visit({ chosen: 'uk' });
  send(song(SHORT, { translations: ALL }));
  await expect(text(page)).toHaveText(UK);
  await text(page).evaluate((el) => {
    const heard = ((window as unknown as { heard: string[] }).heard = [] as string[]);
    new MutationObserver(() => heard.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true });
  });

  await language(page).click();
  await list(page).getByRole('radio', { name: 'English' }).click();
  await expect(text(page)).toHaveText(SHORT);
  await original(page).click();

  await expect(page.getByRole('status')).toHaveText(/^There is no translation/);
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([SHORT]);
});

/** Every button of the foot, and what of them is outside the page or under 44 px. */
const misplaced = (page: Page) =>
  foot(page).evaluate((el) =>
    [...el.querySelectorAll('button')]
      .filter((b) => b.checkVisibility({ visibilityProperty: true }))
      .map((b) => ({ name: b.textContent, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || r.height < 44)
      .map(({ name }) => name),
  );

for (const [name, size, zoom] of [
  ['on the smallest phone', SMALL, 1],
  ['on the smallest phone with doubled text', SMALL, 2],
  ['lying down with doubled text', LYING, 2],
] as const) {
  test(`everything in the foot is on the page and big enough to press, ${name}`, async () => {
    const { page, send } = await visit({ size, chosen: 'uk' });
    await page.addStyleTag({ content: `html { font-size: ${zoom * 100}% !important }` }); // the browser's own text size
    send(song(LONG));
    await expect(original(page)).toBeVisible();
    const closed = await misplaced(page);

    await language(page).click();
    await expect(list(page)).toBeVisible();

    expect([closed, await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)]).toEqual([[], false]);
    expect(await list(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0); // no language is cut at the side
    expect(await text(page).evaluate((el) => el.parentElement!.clientHeight)).toBeGreaterThan(0); // the song is not pushed out
  });
}

for (const themeId of ['classic', 'light']) {
  test(`the song with the button, its explanation and the list have no accessibility findings but the known, in the theme ${themeId}`, async () => {
    const { page, send } = await visit({ chosen: 'uk' });
    send(song(SHORT, { themeId }));
    await original(page).click();
    await expect(why(page)).toBeVisible();
    await checkAccessibility(page, 'Följ med, a song');

    await page.keyboard.press('Escape');
    await language(page).click();
    await expect(list(page)).toBeVisible();

    await checkAccessibility(page, 'Följ med, a song');
  });
}
