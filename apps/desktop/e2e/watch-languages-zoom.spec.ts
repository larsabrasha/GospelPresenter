// A public output in the visitor's language (spec 04 §6, LIVE-R80, R82) where there is little room: the page zoomed in,
// which a browser shows as a smaller one, the browser's own text doubled, and many languages. The song is always seen,
// and everything in the foot can be reached. The rest of the page is watch-languages.spec.ts. Every text is made up.
import { chromium, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { area, LONG, PHONE, SHORT, song, visitor } from './watch-visitor.ts';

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

const CREDITS = 'Text: Anna Exempel, Bertil Påhittad. Musik: Cecilia Provare. © 2026 Förlaget som inte finns';
const MANY = ['en', 'fi', 'de', 'fr', 'es', 'pl', 'ar', 'am', 'uk'];

const visit = (size: { width: number; height: number }, translated = ['uk', 'am', 'ar', 'en'], locale = 'uk-UA') =>
  visitor(host, browser, { size, locale, names: { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet', languages: { original: 'sv', translated } } as never });

const list = (page: Page) => page.getByRole('radiogroup');
const language = (page: Page) => page.getByTestId('watch-language');
const original = (page: Page) => page.getByTestId('watch-original');
const why = (page: Page) => page.getByTestId('watch-original-why');

/** Whether `of` is whole on the page, pressed at its top and its bottom (not scrolled out of the foot), and as wide as what is in it. */
const whole = (of: Locator) =>
  of.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const pressed = [r.top + 2, r.bottom - 2].every((y) => el.contains(document.elementFromPoint((r.left + r.right) / 2, y)));
    return pressed && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
  });
/** How much of the song's place is seen, in px. */
const room = (page: Page) => area(page).evaluate((el) => Math.min(innerHeight, el.getBoundingClientRect().bottom) - Math.max(0, el.getBoundingClientRect().top));

const pages: [name: string, size: { width: number; height: number }, text: number][] = [
  ['390 × 664 at 200 %', { width: 195, height: 332 }, 1],
  ['320 × 568 at 200 %', { width: 160, height: 284 }, 1],
  ['844 × 390 at 200 %', { width: 422, height: 195 }, 1],
  ['390 × 664 at 150 %', { width: 260, height: 443 }, 1],
  ['320 × 568 with doubled text', { width: 320, height: 568 }, 2],
  ['844 × 390 with doubled text', { width: 844, height: 390 }, 2],
];
for (const [name, size, zoom] of pages) {
  test(`the song is seen, and the list, the button and its explanation are reached, ${name}`, async () => {
    const { page, send } = await visit(size);
    await page.addStyleTag({ content: `html { font-size: ${zoom * 100}% !important }` }); // the browser's own text size
    send(song(LONG, { credits: CREDITS }));
    await expect(list(page)).toBeVisible();
    const first = { song: (await room(page)) >= 72, list: await whole(list(page)) };

    await list(page).getByRole('radio', { name: 'Українська' }).click();
    await expect(list(page)).toHaveCount(0);
    const closed = { song: (await room(page)) >= 72, language: await whole(language(page)), original: await whole(original(page)) };
    await original(page).click();
    await expect(why(page)).toBeVisible();

    expect([first, closed, await whole(why(page))]).toEqual([{ song: true, list: true }, { song: true, language: true, original: true }, true]);
  });
}

const lowest: [name: string, size: { width: number; height: number }][] = [
  ['568 × 320', { width: 284, height: 160 }],
  ['667 × 331', { width: 333, height: 165 }],
  ['320 × 454', { width: 160, height: 227 }],
];
for (const [name, size] of lowest) {
  test(`where the whole foot has no room the globe is whole beside the song, and the rest is scrolled to, ${name} at 200 %`, async () => {
    // Arrange
    const { page, send } = await visit(size);
    const now = async () => ({ song: (await room(page)) >= 72, language: await whole(language(page)) });
    send(song(LONG, { credits: CREDITS }));

    // Act: the list closed by a choice, closed from the start the next time, and at the slide after the explanation.
    await list(page).getByRole('radio', { name: 'Українська' }).click();
    await expect(language(page)).toBeFocused();
    const chosen = await now();
    await page.reload();
    await expect(language(page)).toBeVisible();
    send(song(LONG, { credits: CREDITS }));
    await expect(original(page)).toBeVisible();
    const again = await now();
    await original(page).click();
    await expect(why(page)).toBeVisible();
    const explained = { song: (await room(page)) >= 72, original: await whole(original(page)), why: await whole(why(page)) };
    send(song(SHORT, { credits: CREDITS }));
    await expect(why(page)).toHaveCount(0);
    const next = await now();
    await language(page).click();
    await expect(list(page)).toBeVisible();

    // Assert
    const both = { song: true, language: true };
    expect([chosen, again, explained, next, await whole(list(page))]).toEqual([both, both, { song: true, original: true, why: true }, both, true]);
  });
}

test('of the list and the explanation one is open at a time', async () => {
  const { page, send } = await visit(PHONE);
  send(song(LONG));
  await expect(list(page)).toBeVisible();

  await original(page).click();
  await expect(why(page)).toBeVisible();
  await expect(list(page)).toHaveCount(0);
  await expect(original(page)).toBeFocused();
  await language(page).focus();
  await page.keyboard.press('Enter');

  await expect(list(page)).toBeVisible();
  await expect(why(page)).toHaveCount(0);
});

test('the chosen language is seen in a long list, when it opens and when a song takes some of its room', async () => {
  const { page, send } = await visit({ width: 320, height: 400 }, MANY);
  const chosen = list(page).getByRole('radio', { checked: true });
  const inside = async () => {
    const [outer, inner] = [(await list(page).boundingBox())!, (await chosen.boundingBox())!];
    return inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height;
  };
  await expect(chosen).toHaveText('Українська');
  const waiting = await inside();

  send(song(LONG, { credits: CREDITS }));
  await expect(original(page)).toBeVisible();

  await expect.poll(inside).toBe(true);
  expect([waiting, await list(page).evaluate((el) => el.scrollHeight > el.clientHeight)]).toEqual([true, true]);
});
