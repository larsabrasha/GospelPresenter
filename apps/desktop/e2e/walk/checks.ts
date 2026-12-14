// What a random walk checks after each step, with no script: no error in the console and no unhandled rejection, the
// page not blank and not the app's error page, no i18n key shown as text, nothing interactive past the sides of a
// phone's screen, and no row pointing at one that is gone in the server's databases.
import { readFileSync } from 'node:fs';
import type { ConsoleMessage, Page } from '@playwright/test';
import { brokenReferences } from './church.ts';

export interface Problem {
  kind: 'console' | 'pageerror' | 'crash' | 'blank' | 'error-page' | 'i18n-key' | 'off-screen' | 'foreign-key' | 'hang';
  message: string;
}

/** Every UI text's key (apps/web/src/i18n.ts), those with a dot, which a page shows only by mistake. */
const KEYS = [...readFileSync(new URL('../../../web/src/i18n.ts', import.meta.url), 'utf8').matchAll(/^ {2}'([a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+)':/gm)].map((m) => m[1]!);

/** The app's own error pages (apps/web/src/Stopped.tsx): crashed, or did not start. */
const ERROR_PAGES = ['Något gick fel', 'Appen startar inte', 'Ett oväntat fel har inträffat'];

/**
 * Chromium's own error page: a load that failed, as a second computer's does without its host (the app answers with
 * its Servern svarar inte dialog). Nothing runs in it that the walk may wait for: an evaluate there never ends.
 */
export const stranded = (page: Page) => page.url().startsWith('chrome-error://');

/**
 * Network errors a page logs while it is meant to be offline, and the browser's line for any answer that is not 2xx,
 * which the app meets by design (a refusal); both are noted in the console log, not findings.
 */
const EXPECTED_WHEN_OFFLINE = /ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|WebSocket connection to .* failed|Failed to fetch|NetworkError/;
const RESOURCE = /^Failed to load resource/;

/** Listens to a page's console and errors; `take` hands what came since the last call. */
export function watchPage(page: Page, offline: () => boolean) {
  let problems: Problem[] = [];
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
    if (log.length > 300) log.shift();
  };
  page.on('console', (msg: ConsoleMessage) => {
    note(`[${msg.type()}] ${msg.text()}`);
    if (msg.type() !== 'error' || RESOURCE.test(msg.text())) return;
    if (offline() && EXPECTED_WHEN_OFFLINE.test(msg.text())) return;
    problems.push({ kind: 'console', message: msg.text() });
  });
  page.on('pageerror', (e) => {
    note(`[pageerror] ${e.stack ?? e.message}`);
    if (offline() && EXPECTED_WHEN_OFFLINE.test(e.message)) return;
    problems.push({ kind: 'pageerror', message: e.message });
  });
  page.on('crash', () => problems.push({ kind: 'crash', message: 'the page crashed' }));
  // A confirm, alert or leave question would wait for ever; a person would answer it, so does the walk.
  page.on('dialog', (d) => void d.dismiss().catch(() => {}));
  // A file picker opened by a click is not shown (Playwright takes it) and nothing is picked, as a person who cancels.
  page.on('filechooser', () => {});
  return {
    log,
    note,
    take() {
      const p = problems;
      problems = [];
      return p;
    },
  };
}

/** Waits for the step's effects to settle: its animations ended (a spinner's never do), at most a second. */
export async function settle(page: Page) {
  await page.waitForTimeout(150); // a step's own effects (a sheet opening, a sync, a navigation) start after it returns
  if (stranded(page)) return;
  await page
    .evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => null)),
        ),
        new Promise((r) => setTimeout(r, 1_000)), // the most a step waits for animations, as a long one does not end the walk
      ]),
    )
    .catch(() => null); // a page that navigates meanwhile: the checks look at the new one
}

/** Looks at the page as it is now. Runs in the page. */
function lookAtPage({ keys, phone }: { keys: string[]; phone: boolean }) {
  const text = document.body?.innerText ?? '';
  const known = new Set(keys);
  const shown = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const visible = (el: Element | null) => !!el && !el.closest('[aria-hidden=true]') && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!visible(n.parentElement) || n.parentElement!.isContentEditable) continue;
    for (const token of n.textContent!.match(/[a-zA-Z][\w-]*(?:\.[\w-]+)+/g) ?? []) if (known.has(token)) shown.add(token);
  }
  for (const el of document.querySelectorAll('[aria-label],[placeholder],[title]'))
    for (const a of ['aria-label', 'placeholder', 'title'])
      for (const token of el.getAttribute(a)?.match(/[a-zA-Z][\w-]*(?:\.[\w-]+)+/g) ?? []) if (known.has(token)) shown.add(`${token} (${a})`);
  const off: string[] = [];
  if (phone) {
    const vw = document.documentElement.clientWidth;
    // Clipped by a box that scrolls or hides sideways (a row of cards, a week that swipes): not past the screen's side.
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
        if (getComputedStyle(p).overflowX !== 'visible') {
          const r = p.getBoundingClientRect();
          if (r.left >= -1 && r.right <= vw + 1) return true;
        }
      return false;
    };
    for (const node of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=menuitem],[role=tab],[role=switch]')) {
      const el = node as HTMLElement;
      if (el.closest('[inert],[aria-hidden=true]') || getComputedStyle(el).visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || (r.right <= vw + 1 && r.left >= -1) || clipped(el)) continue;
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('data-testid') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
      off.push(`${el.getAttribute('role') ?? el.tagName.toLowerCase()} ‹${name}› at ${Math.round(r.left)}–${Math.round(r.right)} px of ${vw}`);
    }
  }
  // The yellow bar of an error nothing caught (UnexpectedError in apps/web/src/Shell.tsx) counts as an error page.
  const headings = [...document.querySelectorAll('h1,h2,[role=alert]')].map((h) => h.textContent?.trim() ?? '');
  return { blank: text.trim().length === 0 && document.querySelectorAll('img,svg,canvas,video').length === 0, headings, keys: [...shown], off };
}

/** The checks after a step, the console's and the page's errors since the last step among them. */
export async function check(page: Page, serverDir: string, errors: Problem[]): Promise<Problem[]> {
  const problems = [...errors];
  if (stranded(page)) return [...problems, { kind: 'error-page', message: "Chromium's error page: the page did not load" }, ...brokenReferences(serverDir).map((row) => ({ kind: 'foreign-key' as const, message: row }))];
  const phone = (page.viewportSize()?.width ?? 1000) <= 390;
  const look = () => page.evaluate(lookAtPage, { keys: KEYS, phone }).catch(() => null);
  let seen = await look();
  // A page between two (a reload, superadminläge turned off) is empty for a moment: blank only if it stays so.
  for (let i = 0; seen?.blank && i < 10; i++) {
    await page.waitForLoadState('load').catch(() => null);
    await page.waitForTimeout(300); // a page that loads draws within a few of these; blank after ten is a blank page
    seen = await look();
  }
  if (seen) {
    if (seen.blank) problems.push({ kind: 'blank', message: `the page is blank at ${new URL(page.url()).pathname}` });
    for (const h of seen.headings) if (ERROR_PAGES.some((e) => h.startsWith(e))) problems.push({ kind: 'error-page', message: h.slice(0, 80) });
    for (const k of seen.keys) problems.push({ kind: 'i18n-key', message: k });
    for (const o of seen.off) problems.push({ kind: 'off-screen', message: `${o} on ${pathPattern(page.url())}` });
  }
  for (const row of brokenReferences(serverDir)) problems.push({ kind: 'foreign-key', message: row });
  return problems;
}

/** A path with its ids made general, `/presentations/:id`, so one finding on many pages of a kind groups. */
export function pathPattern(url: string): string {
  return new URL(url).pathname.replace(/\/(?=[^/]*\d|[^/]{16,})[^/]+/g, '/:id');
}

/** What groups findings: the kind and the message with its numbers, ids, addresses and quoted texts made general. */
export function signature(p: Problem): string {
  const general = p.message
    .replace(/https?:\/\/[^\s)"']+/g, 'URL')
    .replace(/"[^"]{0,80}"/g, '"…"')
    .replace(/\b[0-9a-f]{8,}\b|\b[\w-]*\d[\w-]*\b/gi, 'N')
    .slice(0, 160);
  return `${p.kind}: ${general}`;
}
