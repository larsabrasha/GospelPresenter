// Timing a page in the built app (start-performance.spec.ts, library-performance.spec.ts): data pushed in as another
// device would, helpers in the page that time an action until what it shows is there, and the measures taken at the
// computer's speed and at a slow tablet's (the CPU 4x slower).
import { expect, type Page } from '@playwright/test';
import { PROTOCOL_VERSION, SCHEMA_VERSION } from '@gp/core';

/** Pushes mutations straight into the server, as another device would, a thousand at a time. */
export async function push(page: Page, mutations: { name: string; args: unknown }[], clientId: string) {
  const numbered = mutations.map((m, i) => ({ id: i + 1, v: 1, ...m }));
  await page.evaluate(
    async ({ all, protocol, schemaVersion, id }) => {
      const session = JSON.parse(localStorage.getItem('gp.session')!) as { token: string };
      const device = JSON.parse(localStorage.getItem('gp.device') ?? 'null') as string | null;
      const headers = { 'content-type': 'application/json', authorization: `Bearer ${session.token}`, ...(device ? { 'x-gp-device': device } : {}) };
      for (let at = 0; at < all.length; at += 1000) {
        const res = await fetch('/api/sync/push', { method: 'POST', headers, body: JSON.stringify({ protocol, schemaVersion, clientId: id, mutations: all.slice(at, at + 1000) }) });
        if (!res.ok) throw new Error(`push ${res.status}: ${await res.text()}`);
      }
    },
    { all: numbered, protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, id: clientId },
  );
}

/**
 * Helpers in the page, put there again after every load: `gpGo(cond, action)` runs the action and `gpDone` resolves
 * with the time `cond()` first held, after the layout; `gpHas` whether an event's row is drawn, `gpText` whether a text is on the page, `gpType` a search typed
 * as a person would, `gpClick` a button by its label or text.
 */
export function pageHelpers() {
  const until = (cond: () => boolean) =>
    new Promise<void>((resolve, reject) => {
      if (cond()) return resolve();
      const mo = new MutationObserver(() => {
        if (!cond()) return;
        mo.disconnect();
        clearTimeout(timer);
        resolve();
      });
      const timer = setTimeout(() => (mo.disconnect(), reject(new Error(`never held: ${cond.toString()}`))), 30_000);
      mo.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
    });
  window.gpArm = (cond) => {
    window.gpDone = until(cond).then(() => {
      void document.body.offsetHeight;
      return performance.now();
    });
  };
  window.gpGo = (cond, action) => {
    window.gpArm(cond);
    window.gpStart = performance.now();
    void action();
  };
  window.gpHas = (id) => !!document.querySelector(`a[href="/calendar/${id}"]`);
  window.gpText = (text) => !!document.body.textContent?.includes(text);
  window.gpType = (value) => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Sök"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  window.gpClick = (label) => {
    const el = [...document.querySelectorAll<HTMLElement>('button, [role="radio"], a')].find((e) => e.getAttribute('aria-label') === label || e.textContent?.trim() === label);
    if (!el) throw new Error(`no ${label}`);
    el.click();
  };
}

declare global {
  interface Window {
    gpArm: (cond: () => boolean) => void;
    gpDone: Promise<number>;
    gpGo: (cond: () => boolean, action: () => unknown) => void;
    gpStart: number;
    gpHas: (id: string) => boolean;
    gpText: (text: string) => boolean;
    gpType: (value: string) => void;
    gpClick: (label: string) => void;
  }
}

/** Runs `act`, a page expression calling `gpGo`, and gives the ms until its condition held. */
export async function timed(page: Page, act: string): Promise<number> {
  await page.evaluate(act);
  return Math.round(await page.evaluate(async () => (await window.gpDone) - window.gpStart));
}

/** Waits until the page expression `expr` holds: the app's CSP refuses waitForFunction's string. */
export async function waitFor(page: Page, expr: string, timeout = 60_000) {
  const until = Date.now() + timeout;
  while (!(await page.evaluate(expr))) {
    if (Date.now() > until) throw new Error(`never: ${expr}`);
    await page.waitForTimeout(100); // polls the page, as waitForFunction would
  }
}

/** The middle of the measures, sorted. */
export const middle = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]!;

/** The median of `runs` measures. */
export async function median(runs: number, once: () => Promise<number>): Promise<number> {
  const all: number[] = [];
  for (let i = 0; i < runs; i++) all.push(await once());
  return middle(all);
}

/** The middle of each measure's runs. */
export function middles(times: Record<string, number[]>): Record<string, number> {
  return Object.fromEntries(Object.entries(times).map(([k, v]) => [k, middle(v)]));
}

/**
 * Measures at the computer's speed and with the CPU 4x slower, logs both, and checks them against `limits`, each
 * flow's ms at normal and slower speed; soft, so every flow over its limit is reported.
 */
export async function measuredTwice(page: Page, title: string, limits: Record<string, [number, number]>, measure: () => Promise<Record<string, number>>) {
  const normal = await measure();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const slow = await measure();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`${title}, median ms, normal / CPU 4x slower:\n${Object.keys(normal).map((k) => `${k}: ${normal[k]} / ${slow[k]}`).join('\n')}`);
  for (const [flow, [fast, slower]] of Object.entries(limits)) {
    expect.soft(normal[flow], flow).toBeLessThan(fast);
    expect.soft(slow[flow], `${flow}, 4x`).toBeLessThan(slower);
  }
  return { normal, slow };
}
