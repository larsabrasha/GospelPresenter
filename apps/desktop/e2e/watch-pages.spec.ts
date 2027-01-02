// A slideshow's page and an overlay in the visitor's language on a public output (spec 04 §6, LIVE-R85): what has a
// translation in it, the rest as it was written, and "Delvis översatt". The first test goes the whole way from the
// translations to a phone and a TV; in the others the output's socket is played by the test. Every text is made up.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { blankPage, type CustomPage, type PublicSlide } from '@gp/core';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, checkAccessibility, openAdmin, openPresentations, setUpHost, startRow } from './flows.ts';
import { push } from './timing.ts';
import { PHONE, song, text, visitor } from './watch-visitor.ts';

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

const button = (page: Page) => page.getByTestId('watch-original');
const why = (page: Page) => page.getByTestId('watch-original-why');
const overlay = (page: Page) => page.getByTestId('watch-overlay');
const lines = (page: Page) => text(page).locator('> div');

/** A phone that reads `lang`, its socket the test's. */
const visit = (lang: string, size = PHONE) =>
  visitor(host, browser, {
    size,
    locale: 'en-US',
    names: { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet', languages: { original: 'sv', translated: ['uk', 'ar'] } },
    prepare: (c) => c.addInitScript((l) => localStorage.setItem('watch-language', l), lang),
  });

const PAGE = 'Välkommen!\n18:30\nTa gärna med en vän.';
const MIXED = [
  { lang: 'uk', text: 'Ласкаво просимо!\n18:30\nTa gärna med en vän.', originalLines: [1, 2] },
  { lang: 'ar', text: 'أهلًا وسهلًا!\n18:30 – 20:00\nTa gärna med en vän.', originalLines: [1, 2] },
];
const WHOLE = [{ lang: 'uk', text: 'Ласкаво просимо!\n18:30\nБеріть із собою друзів.', originalLines: [1] }];
const COFFEE: Partial<PublicSlide> = { overlay: 'Kaffe i trädgården efteråt', overlayTranslations: [{ lang: 'uk', text: 'Після служби — кава в саду' }] };
const page = (over: Partial<PublicSlide>) => song(PAGE, { credits: null, ...over });

const pageOf = (...texts: [id: string, text: string][]): CustomPage => ({
  ...blankPage(),
  elements: texts.map(([id, t], i) => ({ id, kind: 'text', x: 160, y: 100 + i * 220, w: 1600, h: 160, text: t, size: 96, bold: false, italic: false, align: 'center', color: null })),
});
const translate = (kind: string, ownerId: string, elementId: string, content: string, sourceText: string) => ({ name: 'setTextTranslation', args: { kind, ownerId, elementId, lang: 'uk', content, sourceText } });

test("a slideshow and an overlay reach a phone in its language, and as the original where a text has none; the TV's picture has the originals", async () => {
  const at = Date.now();
  const computer = host.page;
  await setUpHost(host);
  await push(
    computer,
    [
      { name: 'createDisplay', args: { id: 'D1', name: 'Kyrkkaffet', code: 'abcdefg', kind: 'public' } },
      { name: 'addTranslationLanguage', args: { lang: 'uk' } },
      { name: 'createCustomSlide', args: { id: 'C1', name: 'Kvällsfika', pages: [pageOf(['a', 'Välkommen!'], ['b', 'Ta gärna med en vän.']), pageOf(['c', 'Hej då!'])], at } },
      translate('slide', 'C1', 'a', 'Ласкаво просимо!', 'Välkommen!'),
      translate('slide', 'C1', 'c', 'Hemlig sida', 'Hej då!'),
      { name: 'createOverlay', args: { id: 'O1', title: 'Fika', page: pageOf(['a', 'Kaffe efteråt']), at } },
      { name: 'createPresentation', args: { id: 'PR1', name: 'Söndag' } },
      { name: 'addCustomSlideToPresentation', args: { itemId: 'I1', presentationId: 'PR1', slideId: 'C1' } },
    ],
    'e2e-pages',
  );
  const phone = await browser.newPage({ locale: 'uk-UA' });
  const frames: string[] = [];
  phone.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  await phone.goto(`${host.base}/watch/abcdefg`);
  const tv = await browser.newPage();
  await tv.goto(`${host.base}/display`);
  await openAdmin(computer, 'Utgångar');
  await addScreen(computer, tv, 'Kyrksal');
  await openPresentations(computer);
  await (await startRow(computer, 'Söndag')).click();
  await computer.getByRole('button', { name: 'Starta presentation' }).click();
  await computer.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrkkaffet').check();
  await computer.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal').check();

  await computer.getByRole('button', { name: 'Kvällsfika', exact: true }).click();
  await computer.getByRole('button', { name: 'Kvällsfika 1' }).click();
  await expect(lines(phone)).toHaveText(['Ласкаво просимо!', 'Ta gärna med en vän.'], { timeout: 5_000 });
  await expect(button(phone)).toHaveText('Partly translated');
  await expect(tv.getByTestId('output')).toContainText('Välkommen!', { timeout: 5_000 });
  await expect(tv.getByTestId('output')).not.toContainText('Ласкаво');

  // The last text is translated while the page is shown, then an overlay comes over it, and that is translated too.
  await push(computer, [translate('slide', 'C1', 'b', 'Беріть із собою друзів.', 'Ta gärna med en vän.')], 'e2e-rest');
  await expect(text(phone)).toHaveText('Ласкаво просимо! Беріть із собою друзів.', { timeout: 10_000 });
  await expect(button(phone)).toBeHidden();
  await computer.getByRole('list', { name: 'Överlägg' }).getByLabel('Fika').check();
  await expect(overlay(phone)).toHaveText('Kaffe efteråt', { timeout: 5_000 });
  await expect(button(phone)).toHaveText('Partly translated');
  await push(computer, [translate('overlay', 'O1', 'a', 'Кава після служби', 'Kaffe efteråt')], 'e2e-overlay');
  await expect(overlay(phone)).toHaveText('Кава після служби', { timeout: 10_000 });
  await expect(button(phone)).toBeHidden();

  // One changed is the original until someone has looked it over. The other page's text and the ids never left the computer.
  await push(computer, [{ name: 'updateOverlay', args: { id: 'O1', page: pageOf(['a', 'Te efteråt']), at: at + 1000 } }], 'e2e-changed');
  await expect(overlay(phone)).toHaveText('Te efteråt', { timeout: 10_000 });
  await expect(button(phone)).toHaveText('Partly translated');
  expect(frames.join('\n')).not.toMatch(/Hemlig sida|element|owner|source/i);
});

test('with the feature off a phone is told nothing of an overlay that is not translated, and still has the translations that are made', async () => {
  const off = await launch({ env: { GP_NEW_FEATURES: 'off' } });
  try {
    const at = Date.now();
    const computer = off.page;
    await setUpHost(off);
    await push(
      computer,
      [
        { name: 'createDisplay', args: { id: 'D1', name: 'Kyrkkaffet', code: 'abcdefg', kind: 'public' } },
        { name: 'addTranslationLanguage', args: { lang: 'uk' } },
        { name: 'createCustomSlide', args: { id: 'C1', name: 'Kvällsfika', pages: [pageOf(['a', 'Välkommen!'])], at } },
        translate('slide', 'C1', 'a', 'Ласкаво просимо!', 'Välkommen!'),
        { name: 'createOverlay', args: { id: 'O1', title: 'Fika', page: pageOf(['a', 'Kaffe efteråt']), at } },
        { name: 'createPresentation', args: { id: 'PR1', name: 'Söndag' } },
        { name: 'addCustomSlideToPresentation', args: { itemId: 'I1', presentationId: 'PR1', slideId: 'C1' } },
      ],
      'e2e-off',
    );
    const phone = await browser.newPage({ locale: 'uk-UA' });
    const frames: string[] = [];
    phone.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
    await phone.goto(`${off.base}/watch/abcdefg`);
    await openPresentations(computer);
    await (await startRow(computer, 'Söndag')).click();
    await computer.getByRole('button', { name: 'Starta presentation' }).click();
    await computer.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrkkaffet').check();

    await computer.getByRole('button', { name: 'Kvällsfika', exact: true }).click();
    await computer.getByRole('button', { name: 'Kvällsfika 1' }).click();
    await computer.getByRole('list', { name: 'Överlägg' }).getByLabel('Fika').check();

    await expect(overlay(phone)).toHaveText('Kaffe efteråt', { timeout: 10_000 });
    await expect(text(phone)).toHaveText('Ласкаво просимо!');
    await expect(button(phone)).toBeHidden();
    expect(frames.join('\n')).not.toContain('overlayTranslations');
  } finally {
    await off.app.close();
  }
});

test('each text says which language it is in, and a press on the button says why', async () => {
  const { page: phone, send } = await visit('uk');

  send(page({ translations: MIXED }));
  await expect(lines(phone)).toHaveText(['Ласкаво просимо!', '18:30', 'Ta gärna med en vän.']);
  expect(await lines(phone).evaluateAll((all) => all.map((el) => (el as HTMLElement).lang))).toEqual(['uk', 'uk', 'sv']);
  await button(phone).click();

  await expect(button(phone)).toHaveText('Partly translated');
  await expect(why(phone)).toHaveText('Some of the text is not translated yet. That part is shown in the language it is written in.');
  await checkAccessibility(phone, 'Följ med, a page in two languages');
});

const shown: [what: string, over: Partial<PublicSlide>, says: string | null][] = [
  ['a page whose only original is a time', { translations: WHOLE }, null],
  ['an overlay without a translation over a page that has one', { translations: WHOLE, ...COFFEE, overlayTranslations: [] }, 'Partly translated'],
  ['an overlay with a translation', { translations: WHOLE, ...COFFEE }, null],
  ['an overlay from an app that does not say', { translations: WHOLE, overlay: 'Kaffe' }, null],
  ['an overlay with a translation over a page without one', COFFEE, 'Partly translated'],
  ['neither translated', { ...COFFEE, overlayTranslations: [] }, 'Showing original'],
  ['an overlay without a translation over a picture', { kind: 'media', text: '', image: 'a'.repeat(64), ...COFFEE, overlayTranslations: [] }, 'Showing original'],
];
for (const [what, over, says] of shown) {
  test(`the button says ${says ?? 'nothing'}: ${what}`, async () => {
    const { page: phone, send } = await visit('uk');

    send(page(over));
    await expect(phone.getByTestId('watch-slide')).toBeVisible();

    if (says) await expect(button(phone)).toHaveText(says);
    await expect(button(phone)).toBeVisible({ visible: says !== null });
  });
}

test('the overlay changes language with the page, without a network', async () => {
  const { page: phone, context, send } = await visit('uk');
  send(page({ translations: WHOLE, ...COFFEE }));
  await expect(overlay(phone)).toHaveText('Після служби — кава в саду');
  await expect(overlay(phone)).toHaveAttribute('lang', 'uk');
  await context.setOffline(true);

  await phone.getByTestId('watch-language').click();
  await phone.getByRole('radio', { name: 'Svenska' }).click();

  await expect(overlay(phone)).toHaveText('Kaffe i trädgården efteråt');
  await expect(overlay(phone)).toHaveAttribute('lang', 'sv');
  await expect(button(phone)).toBeHidden();
});

test('in Arabic a translation is read from the right, a Swedish line from the left and a time as it was written', async () => {
  const { page: phone, send } = await visit('ar');

  send(page({ translations: MIXED, themeId: 'light' }));
  await expect(lines(phone)).toHaveCount(3);

  expect(await lines(phone).evaluateAll((all) => all.map((el) => getComputedStyle(el.querySelector('bdi') ?? el).direction))).toEqual(['rtl', 'ltr', 'ltr']);
  // "18:30" stands to the left of "20:00", which the right-to-left page would turn round.
  const x = await lines(phone).nth(1).evaluate((el) => {
    const words = el.querySelector('bdi')!.firstChild!;
    return [0, 8].map((from) => {
      const range = document.createRange();
      range.setStart(words, from);
      range.setEnd(words, from + 5);
      return range.getBoundingClientRect().x;
    });
  });
  expect(x[0]).toBeLessThan(x[1]!);
});

test('a text in two languages is shown as text, never as HTML, and keeps its blank lines', async () => {
  const { page: phone, send } = await visit('uk');

  send(page({ translations: [{ lang: 'uk', text: '<b>Кава</b>\n\n<img src=x onerror=alert(1)>', originalLines: [2] }], overlay: 'Kaffe', overlayTranslations: [{ lang: 'uk', text: '<i>Кава</i>\nKaffe', originalLines: [1] }] }));

  await expect(lines(phone)).toHaveText(['<b>Кава</b>', '', '<img src=x onerror=alert(1)>']);
  await expect(overlay(phone).locator('> div')).toHaveText(['<i>Кава</i>', 'Kaffe']);
  expect(await phone.locator('b, i, [data-testid="watch-text"] img').count()).toBe(0);
  const heights = await lines(phone).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
  expect(heights[1]).toBe(heights[0]);
});

for (const [name, size] of [
  ['a small phone', { width: 320, height: 568 }],
  ['a phone lying down', { width: 844, height: 390 }],
] as const) {
  test(`the button and the language are on the page whole, ${name}`, async () => {
    const { page: phone, send } = await visit('uk', size);

    send(page({ translations: MIXED, ...COFFEE }));
    await expect(button(phone)).toBeVisible();

    for (const of of [button(phone), phone.getByTestId('watch-language')]) {
      const box = (await of.boundingBox())!;
      expect([box.x >= 0, box.y >= 0, box.x + box.width <= size.width, box.y + box.height <= size.height, box.height >= 44]).toEqual([true, true, true, true, true]);
    }
  });
}
