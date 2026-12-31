// Reading on a public output (spec 04 §6, LIVE-R31, LIVE-R76): the waiting page, the text made larger and what a screen
// reader is told. The page is the host's own; the output's socket is played by the test, so each slide is as it says.
import { chromium, expect, test, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import { CLASSIC, type PublicSlide, type WatchEvent } from '@gp/core';
import { type Desktop, launch, MUTED } from './apps.ts';
import { checkAccessibility } from './flows.ts';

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

const PHONE = { width: 390, height: 664 };
const SHORT = 'Ljuset vaknar över staden\noch vi samlas här igen\nVarje morgon bär ett löfte\nom en framtid och en vän';
const LONG = `${SHORT}\nNär vi går på mörka vägar\noch när natten känns för lång\nlyser barmhärtigheten för oss\noch vi sjunger samma sång`;

const song = (text: string, more: Partial<PublicSlide> = {}): WatchEvent => ({
  type: 'slide',
  slide: { kind: 'song', text, verses: null, image: null, credits: 'Text: Anna Exempel', themeId: 'classic', overlay: null, ...more },
});

/** A visitor's page, and the server's end of its socket. */
interface Visitor {
  page: Page;
  context: BrowserContext;
  send(e: WatchEvent): void;
  /** The connection drops; the page opens a new one, which is sent `first`. */
  drop(first: WatchEvent[]): Promise<void>;
}

async function visit(size = PHONE, names = { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet' }, prepare?: (c: BrowserContext) => Promise<unknown>): Promise<Visitor> {
  const context = await browser.newContext({ viewport: size, locale: 'sv-SE' });
  await prepare?.(context);
  let socket: WebSocketRoute | undefined;
  let first: WatchEvent[] = [];
  let opened = 0;
  await context.route('**/api/watch/*/exists', (r) => r.fulfill({ status: 200 }));
  await context.routeWebSocket(/\/api\/watch\/[^/]+\/socket/, (ws) => {
    socket = ws;
    opened++;
    ws.onMessage(() => {});
    for (const e of [{ type: 'meta', ...names } as const, ...first]) ws.send(JSON.stringify(e));
  });
  const page = await context.newPage();
  await page.goto(`${host.base}/watch/abcdefg`);
  await expect(page).toHaveTitle(names.orgName || 'Gospel Presenter'); // the names have come
  return {
    page,
    context,
    send: (e) => socket!.send(JSON.stringify(e)),
    async drop(events) {
      first = events;
      const before = opened;
      await socket!.close();
      await expect.poll(() => opened, { timeout: 10_000 }).toBeGreaterThan(before);
    },
  };
}

const area = (page: Page) => page.getByTestId('watch-text-area');
const text = (page: Page) => page.getByTestId('watch-text');
const aa = (page: Page) => page.getByRole('button', { name: /^Textstorlek/ });
const fontSize = async (page: Page) => Number.parseFloat(await text(page).evaluate((el) => getComputedStyle(el).fontSize));

/** Where the words are in the box that scrolls them: above or below what is seen of it, or beside the page. */
const seen = (page: Page) =>
  text(page).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const words = range.getBoundingClientRect();
    const box = el.parentElement!.getBoundingClientRect();
    return { above: words.top < box.top, below: words.bottom > box.bottom, beside: words.left < 0 || words.right > innerWidth, sideways: el.scrollWidth > el.clientWidth };
  });

/** What a screen reader hears of the song: each change to the element that is read aloud, as its whole text then. */
async function listen(page: Page, testId: 'watch-text' | 'watch-overlay') {
  await page.getByTestId(testId).evaluate((el) => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver(() => heard.push(el.textContent!)).observe(el, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

test('the waiting page names the church and says when the text comes, before the start and while it is black', async () => {
  const { page, send } = await visit();
  const waiting = page.getByTestId('watch-waiting');
  await expect(waiting).toContainText('Björkbackens församling');
  await expect(waiting).toContainText('Texten visas här när den är på');
  await expect(waiting).not.toContainText('Kyrkkaffet');

  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);
  send({ type: 'idle' });

  await expect(waiting).toContainText('Björkbackens församling');
  await expect(text(page)).toHaveText('Texten visas här när den är på');
});

test('the waiting page names the output where the church has no name', async () => {
  const { page } = await visit(PHONE, { orgName: '', outputName: 'Kyrkkaffet' });

  await expect(page.getByTestId('watch-waiting')).toContainText('Kyrkkaffet');
});

test('the waiting page and the song have no accessibility findings but the known', async () => {
  const { page, send } = await visit();
  await checkAccessibility(page, 'Följ med, waiting');

  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);

  await checkAccessibility(page, 'Följ med, a song');
});

// The sizes and lines of the page before it had Aa: they are to stay (issue 78).
for (const { width, height, size, lines } of [
  { width: 320, height: 568, size: 20, lines: 4 },
  { width: 390, height: 664, size: 24.375, lines: 4 },
  { width: 844, height: 390, size: 27.08, lines: 4 },
  { width: 1280, height: 720, size: 50, lines: 4 },
]) {
  test(`the song is ${size} px from the start at ${width} × ${height}`, async () => {
    const { page, send } = await visit({ width, height });
    send(song(SHORT));
    await expect(text(page)).toHaveText(SHORT);

    expect(await fontSize(page)).toBeCloseTo(size, 1);
    const inner = await text(page).evaluate((el) => el.clientHeight - Number.parseFloat(getComputedStyle(el).paddingTop) * 2);
    expect(Math.round(inner / (size * 1.4))).toBe(lines);
  });
}

test('Aa makes the song larger in two steps and then as it was, and nothing else', async () => {
  const { page, send } = await visit();
  send(song(SHORT));
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: normal');
  const normal = await fontSize(page);
  const credits = page.getByText('Text: Anna Exempel');
  const creditsBox = await credits.boundingBox();

  await aa(page).click();
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: större');
  expect(await fontSize(page)).toBeCloseTo(normal * 1.5, 1);
  await aa(page).click();
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: störst');
  expect(await fontSize(page)).toBeCloseTo(normal * 2, 1);
  expect(await credits.boundingBox()).toEqual(creditsBox);
  await aa(page).click();
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: normal');
  expect(await fontSize(page)).toBeCloseTo(normal, 1);
});

test('the size chosen with Aa is kept on the device', async () => {
  const { page, context, send } = await visit();
  send(song(SHORT));
  await aa(page).click();
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: större');

  const again = await context.newPage();
  await again.goto(page.url());
  await expect(again).toHaveTitle('Björkbackens församling');
  send(song(SHORT));

  await expect(aa(again)).toHaveAccessibleName('Textstorlek: större');
});

test('Aa works where the browser refuses to keep anything', async () => {
  const { page, send } = await visit(PHONE, undefined, (c) =>
    c.addInitScript(() => {
      const refuse = () => {
        throw new DOMException('refused', 'SecurityError');
      };
      Object.defineProperty(window, 'localStorage', { get: refuse });
    }),
  );
  send(song(SHORT));
  const normal = await fontSize(page);

  await aa(page).click();

  await expect(aa(page)).toHaveAccessibleName('Textstorlek: större');
  expect(await fontSize(page)).toBeCloseTo(normal * 1.5, 1);
});

test('Aa is there only with a text to make larger', async () => {
  const { page, send } = await visit();
  await expect(page.getByRole('button')).toHaveCount(0); // the waiting page

  send(song(SHORT));
  await expect(aa(page)).toBeVisible();

  send(song('', { kind: 'media', credits: null }));
  await expect(page.getByRole('button')).toHaveCount(0); // a picture or a video's still

  send(song('', { credits: null, overlay: 'Välkommen' }));
  await expect(page.getByTestId('watch-overlay')).toHaveText('Välkommen');
  await expect(page.getByRole('button')).toHaveCount(0); // an overlay on its own
});

test('a new text is read aloud once, and one that comes again is not', async () => {
  const { page, send, drop } = await visit();
  const region = text(page);
  await expect(region).toHaveAttribute('aria-live', 'polite');
  await expect(region).toHaveAttribute('aria-atomic', 'true');
  const heard = await listen(page, 'watch-text');

  send(song(SHORT));
  await expect(region).toHaveText(SHORT);
  send(song(SHORT)); // the same slide told again, as with a change of its overlay or theme
  await aa(page).click();
  await drop([song(SHORT)]);
  await drop([song(LONG)]);
  await expect(region).toHaveText(LONG);
  send({ type: 'idle' });
  await expect(region).toHaveText('Texten visas här när den är på');

  // The credits, the church's name and the button are in none of them.
  expect(await heard()).toEqual([SHORT, LONG, 'Texten visas här när den är på']);
});

test('a Bible text is read aloud whole, once', async () => {
  const { page, send } = await visit();
  const heard = await listen(page, 'watch-text');
  const reading = (from: number) =>
    song('', { kind: 'bible', verses: [{ n: from, t: `Vers ${from} här.` }, { n: from + 1, t: `Vers ${from + 1} här.` }] });

  send(reading(1));
  await expect(text(page)).toContainText('Vers 2 här.');
  send(reading(3));
  await expect(text(page)).toContainText('Vers 4 här.');

  expect(await heard()).toEqual(['1 Vers 1 här. 2 Vers 2 här.', '3 Vers 3 här. 4 Vers 4 här.']);
});

test('an overlay is read aloud on its own, without the song again', async () => {
  const { page, send } = await visit();
  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);
  const overlay = page.getByTestId('watch-overlay');
  await expect(overlay).toHaveAttribute('aria-live', 'polite');
  const songHeard = await listen(page, 'watch-text');

  send(song(SHORT, { overlay: 'Välkommen' }));
  await expect(overlay).toHaveText('Välkommen');

  expect(await songHeard()).toEqual([]);
});

test('eight lines are seen whole at the normal size on an iPhone lying down', async () => {
  const { page, context, send } = await visit({ width: 844, height: 340 });
  // Beside the camera and over the home indicator, as Safari tells of them.
  await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 47, right: 47, bottom: 21 } });

  send(song(LONG));
  await expect(text(page)).toHaveText(LONG);

  expect(await seen(page)).toEqual({ above: false, below: false, beside: false, sideways: false });
  expect(await area(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});

test('an overlay has its own place above a text made larger, and is the same element to a screen reader', async () => {
  const { page, send } = await visit();
  const overlay = page.getByTestId('watch-overlay');
  const element = await overlay.elementHandle();
  const heard = await listen(page, 'watch-overlay');
  send(song(LONG, { overlay: 'Välkommen' }));

  await aa(page).click();
  await expect(aa(page)).toHaveAccessibleName('Textstorlek: större');

  const above = (await overlay.boundingBox())!;
  expect(above.y + above.height).toBeLessThanOrEqual((await area(page).boundingBox())!.y);
  expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
  expect(await heard()).toEqual(['Välkommen']);
});

test('the keyboard stops at a text, which it scrolls, and not at the waiting page', async () => {
  const { page, send } = await visit();
  await page.keyboard.press('Tab');
  await expect(area(page)).not.toBeFocused();

  send(song(SHORT));
  await expect(text(page)).toHaveText(SHORT);
  await page.keyboard.press('Tab');

  await expect(area(page)).toBeFocused();
});

test('a long verse at the largest size is reached whole by scrolling, on the smallest phone too', async () => {
  const { page, send } = await visit({ width: 320, height: 568 });
  send(song(LONG));
  await aa(page).click();
  await aa(page).click();
  const foot = await aa(page).boundingBox();

  expect(await seen(page)).toEqual({ above: false, below: true, beside: false, sideways: false });
  // The keyboard scrolls it.
  await area(page).focus();
  await page.keyboard.press('End');
  await expect.poll(() => seen(page)).toEqual({ above: true, below: false, beside: false, sideways: false });
  expect(await aa(page).boundingBox()).toEqual(foot);
});

test('a new slide starts at its top; the same one told again stays where the reader is', async () => {
  const { page, send } = await visit();
  send(song(LONG));
  await aa(page).click();
  await aa(page).click();
  await area(page).evaluate((el) => el.scrollTo(0, 200));

  send(song(LONG, { overlay: 'Välkommen' }));
  await expect(page.getByTestId('watch-overlay')).toHaveText('Välkommen');
  expect(await area(page).evaluate((el) => el.scrollTop)).toBe(200);

  send(song(`Vers två\n${LONG}`));
  await expect(text(page)).toContainText('Vers två');
  expect(await area(page).evaluate((el) => el.scrollTop)).toBe(0);
});

const { song: classic } = CLASSIC.definition;
/** A church's own theme, white on white but for the text's black outline: its picture never reaches this page. */
const OUTLINED = { ...CLASSIC.definition, song: { ...classic, background: { ...classic.background, color: '#ffffff' }, main: { ...classic.main, color: '#ffffff', outline: 4 } } };

for (const [name, theme] of [
  ['classic', { themeId: 'classic' }],
  ['light', { themeId: 'light' }],
  ['blue', { themeId: 'blue' }],
  ['terminal', { themeId: 'terminal' }],
  ['own', { themeId: 'own', theme: OUTLINED }],
] as const) {
  test(`Aa is drawn as the song's text and is pressed through an overlay, in the theme ${name}`, async () => {
    const { page, send } = await visit();
    send(song(LONG, { ...theme, overlay: 'Välkommen' }));
    await expect(text(page)).toHaveText(LONG);
    const drawn = (el: Element) => {
      const { color, textShadow, webkitTextStrokeColor, webkitTextStrokeWidth } = getComputedStyle(el);
      return { color, textShadow, webkitTextStrokeColor, webkitTextStrokeWidth };
    };

    expect(await aa(page).evaluate(drawn)).toEqual(await text(page).evaluate(drawn));
    await aa(page).click();
    await expect(aa(page)).toHaveAccessibleName('Textstorlek: större');
  });
}
