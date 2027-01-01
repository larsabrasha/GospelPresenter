// A visitor's page on a public output, its socket played by the test, so each slide is as the test says.
import { expect, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import type { PublicSlide, WatchEvent, WatchLanguages } from '@gp/core';
import type { Desktop } from './apps.ts';

export const PHONE = { width: 390, height: 664 };
export const SHORT = 'Ljuset vaknar över staden\noch vi samlas här igen\nVarje morgon bär ett löfte\nom en framtid och en vän';
export const LONG = `${SHORT}\nNär vi går på mörka vägar\noch när natten känns för lång\nlyser barmhärtigheten för oss\noch vi sjunger samma sång`;

/** A song's slide; `rev`, which one it is, where it matters. */
export const song = (text: string, more: Partial<PublicSlide> = {}, rev?: number): WatchEvent => ({
  type: 'slide',
  rev,
  slide: { kind: 'song', text, verses: null, image: null, credits: 'Text: Anna Exempel', themeId: 'classic', overlay: null, ...more },
});

/** A visitor's page, and the server's end of its socket. */
export interface Visitor {
  page: Page;
  context: BrowserContext;
  send(e: WatchEvent): void;
  /** The connection drops; the page opens a new one, which is sent `first`. */
  drop(first: WatchEvent[]): Promise<void>;
}

interface Visit {
  size?: { width: number; height: number };
  locale?: string;
  names?: { orgName: string; outputName: string; languages?: WatchLanguages };
  prepare?: (c: BrowserContext) => Promise<unknown>;
}

/** Opens `host`'s page of a public output in a browser of its own. */
export async function visitor(host: Desktop, browser: Browser, { size = PHONE, locale = 'sv-SE', names = { orgName: 'Björkbackens församling', outputName: 'Kyrkkaffet' }, prepare }: Visit = {}): Promise<Visitor> {
  const context = await browser.newContext({ viewport: size, locale });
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

export const area = (page: Page) => page.getByTestId('watch-text-area');
export const text = (page: Page) => page.getByTestId('watch-text');

/** Where the words are in the box that scrolls them: above or below what is seen of it, or beside the page. */
export const seen = (page: Page) =>
  text(page).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const words = range.getBoundingClientRect();
    const box = el.parentElement!.getBoundingClientRect();
    return { above: words.top < box.top, below: words.bottom > box.bottom, beside: words.left < 0 || words.right > innerWidth, sideways: el.scrollWidth > el.clientWidth };
  });
