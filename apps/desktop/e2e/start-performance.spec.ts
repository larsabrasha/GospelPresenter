// How quickly the start page answers with a large church (docs/performance.md, "The start page"): 3 600 events, two a
// day over seven years, 1 000 of them coming, each with seven fields, a room and a calendar, a third with a
// presentation. Lista, Tabell and Vecka, each opened, searched, filtered and changed from another device.
import { expect, test, type Page } from '@playwright/test';
import { PROTOCOL_VERSION, SCHEMA_VERSION } from '@gp/core';
import { type Desktop, launch } from './apps.ts';
import { setUpHost } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** Pushes mutations straight into the server, as another device would, a thousand at a time. */
async function push(page: Page, mutations: { name: string; args: unknown }[], clientId: string) {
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

const EVENTS = 3600;
const PAST = 2600;
/** Today's first event, the first row of Lista and Tabell; it has no presentation. */
const FIRST = `e${PAST}`;

/** The date `offset` days from today, `YYYY-MM-DD`. */
function dayFrom(offset: number) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toLocaleDateString('sv-SE');
}

async function seed(page: Page) {
  const at = Date.now();
  const m: { name: string; args: unknown }[] = [{ name: 'createCalendar', args: { id: 'c2', name: 'Ungdom', color: 1, at } }];
  for (let r = 0; r < 6; r++) m.push({ name: 'createRoom', args: { id: `r${r}`, name: `Rum ${r}`, at } });
  m.push({ name: 'createEvent', args: { id: 'tpl', title: 'Gudstjänst', date: null, isTemplate: true, at } });
  for (const [k, name] of ['Mötesledning', 'Predikan', 'Musik', 'Ljud', 'Bild', 'Kaffe', 'Söndagsskola'].entries()) m.push({ name: 'addEventField', args: { id: `tf${k}`, eventId: 'tpl', name } });
  for (let i = 0; i < EVENTS; i++) {
    const id = `e${i}`;
    const evening = i % 2 === 1;
    // From the template, so with its seven fields (`{id}~{field}`), four of them filled.
    m.push({ name: 'createEvent', args: { id, title: `Gudstjänst ${i}`, date: dayFrom(Math.floor((i - PAST) / 2)), time: evening ? '18:00' : '11:00', endTime: evening ? '19:00' : '12:00', template: 'tpl', ...(i % 5 ? {} : { calendarId: 'c2' }), at } });
    for (let k = 0; k < 4; k++) m.push({ name: 'updateEventField', args: { id: `${id}~tf${k}`, entries: [{ text: `Namn ${(i * 7 + k) % 60}` }] } });
    m.push({ name: 'setEventRooms', args: { eventId: id, roomIds: [`r${i % 6}`], at } });
    if (i % 3 === 0) m.push({ name: 'createPresentationForEvent', args: { eventId: id, presentationId: `p${i}`, name: `Gudstjänst ${i}`, at } });
  }
  await push(page, m, `perf-seed-${at}`);
}

/**
 * Helpers in the page, put there again after every load: `gpGo(cond, action)` runs the action and `gpDone` resolves
 * with the time `cond()` first held, after the layout; `gpHas` whether an event's row is drawn, `gpType` a search typed
 * as a person would, `gpClick` a button by its label or text.
 */
function pageHelpers() {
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
    gpType: (value: string) => void;
    gpClick: (label: string) => void;
  }
}

/** Runs `act`, a page expression calling `gpGo`, and gives the ms until its condition held. */
async function timed(page: Page, act: string): Promise<number> {
  await page.evaluate(act);
  return Math.round(await page.evaluate(async () => (await window.gpDone) - window.gpStart));
}

/** Waits until the page expression `expr` holds: the app's CSP refuses waitForFunction's string. */
async function waitFor(page: Page, expr: string, timeout = 60_000) {
  const until = Date.now() + timeout;
  while (!(await page.evaluate(expr))) {
    if (Date.now() > until) throw new Error(`never: ${expr}`);
    await page.waitForTimeout(100); // polls the page, as waitForFunction would
  }
}

const middle = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]!;

async function median(runs: number, once: () => Promise<number>): Promise<number> {
  const all: number[] = [];
  for (let i = 0; i < runs; i++) all.push(await once());
  return middle(all);
}

const VIEWS = [
  ['list', 'Lista', `gpHas('${FIRST}')`],
  ['table', 'Tabell', `!!document.querySelector('table') && gpHas('${FIRST}')`],
  ['week', 'Vecka', `gpHas('${FIRST}')`],
] as const;

/** The steps measured in a view, each run in this order, so each starts where the one before left the page. */
function steps(view: string): [string, string][] {
  const search: [string, string][] =
    view === 'week'
      ? [
          ['search', `gpGo(() => !gpHas('${FIRST}'), () => gpType('3599'))`],
          ['search emptied', `gpGo(() => gpHas('${FIRST}'), () => gpType(''))`],
        ]
      : [
          // The first key reads every event, the past too, oldest first; the rest are the same events filtered.
          ['search first key', `gpGo(() => gpHas('e0'), () => gpType('g'))`],
          ['search narrows', `gpGo(() => !gpHas('e0') && gpHas('e1234'), () => gpType('gudstjänst 1234'))`],
          ['search widens', `gpGo(() => gpHas('e0'), () => gpType('g'))`],
          ['search emptied', `gpGo(() => gpHas('${FIRST}') && !gpHas('e0'), () => gpType(''))`],
        ];
  return [...search, ['filter on', `gpGo(() => !gpHas('${FIRST}'), () => gpClick('Med presentation'))`], ['filter off', `gpGo(() => gpHas('${FIRST}'), () => gpClick('Med presentation'))`]];
}

/** Each flow's median of `runs` runs, in ms, by name. */
async function measure(page: Page, runs: number): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [view, label, shown] of VIEWS) {
    await page.evaluate((l) => window.gpClick(l), label);
    await waitFor(page, shown);
    // From an event's page back by the logo (Inställningar opens over the start page, which stays drawn under it).
    out[`${view}: opened`] = await median(runs, async () => {
      await page.evaluate(() => document.querySelector<HTMLElement>('a[href="/calendar/e2602"]')!.click());
      await waitFor(page, `!gpHas('${FIRST}') && !document.querySelector('[aria-label="Visa som"]')`);
      return timed(page, `gpGo(() => ${shown}, () => document.querySelector('a[href="/"]').click())`);
    });
    const times = new Map<string, number[]>();
    for (let i = 0; i < runs; i++) for (const [name, act] of steps(view)) times.set(name, [...(times.get(name) ?? []), await timed(page, act)]);
    for (const [name, all] of times) out[`${view}: ${name}`] = middle(all);
    let n = 0;
    out[`${view}: a change synced`] = await median(runs, async () => {
      const title = `Ändrad ${view} ${n++}`;
      await page.waitForTimeout(700); // the server's poke window (500 ms) passes, so the change is announced at once
      await page.evaluate((t) => window.gpArm(() => !!document.body.textContent?.includes(t)), title);
      await page.evaluate(() => (window.gpStart = performance.now()));
      await push(page, [{ name: 'updateEvent', args: { id: FIRST, title, at: Date.now() } }], `perf-other-${Date.now()}`);
      return Math.round(await page.evaluate(async () => (await window.gpDone) - window.gpStart));
    });
  }
  await page.evaluate(() => window.gpClick('Lista'));
  await waitFor(page, `gpHas('${FIRST}')`);
  const toTable = `gpGo(() => !!document.querySelector('table') && gpHas('${FIRST}'), () => gpClick('Tabell'))`;
  const toList = `gpGo(() => !document.querySelector('table') && gpHas('${FIRST}'), () => gpClick('Lista'))`;
  const switches = { table: [] as number[], list: [] as number[] };
  for (let i = 0; i < runs; i++) {
    switches.table.push(await timed(page, toTable));
    switches.list.push(await timed(page, toList));
  }
  out['Lista to Tabell'] = middle(switches.table);
  out['Tabell to Lista'] = middle(switches.list);
  // The window's start: a reload, from the navigation's start until Lista shows today's event.
  out['reload'] = await median(runs, async () => {
    await page.reload({ waitUntil: 'commit' });
    return page.evaluate(async (first) => {
      const until = performance.now() + 30_000;
      while (!document.querySelector(`a[href="/calendar/${first}"]`)) {
        if (performance.now() > until) throw new Error(`the start page never showed ${first}`);
        await new Promise((r) => setTimeout(r, 5)); // polls the page for the list, 5 ms at a time
      }
      return Math.round(performance.now());
    }, FIRST);
  });
  return out;
}

/** About 2-3 times what was measured on 2026-12-09 (docs/performance.md), normal / CPU 4× slower. */
const LIMITS: Record<string, [number, number]> = {
  'list: opened': [300, 400],
  'list: search first key': [400, 800],
  'list: search narrows': [100, 200],
  'list: search widens': [100, 200],
  'list: search emptied': [150, 300],
  'list: filter on': [100, 200],
  'list: filter off': [100, 200],
  'list: a change synced': [200, 300],
  'table: opened': [300, 500],
  'table: search first key': [400, 800],
  'table: search narrows': [100, 200],
  'table: search widens': [100, 300],
  'table: search emptied': [200, 500],
  'table: filter on': [100, 300],
  'table: filter off': [100, 300],
  'table: a change synced': [300, 400],
  'week: opened': [200, 200],
  'week: search': [100, 200],
  'week: search emptied': [100, 200],
  'week: filter on': [100, 200],
  'week: filter off': [100, 200],
  'week: a change synced': [100, 200],
  'Lista to Tabell': [300, 500],
  'Tabell to Lista': [300, 400],
  reload: [4000, 5000],
};

test('the start page with 3 600 events: Lista, Tabell and Vecka opened, searched, filtered and changed, measured', async () => {
  test.setTimeout(600_000);
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  await page.addInitScript(pageHelpers);
  await page.evaluate(pageHelpers);
  await seed(page);
  await waitFor(page, `gpHas('${FIRST}')`, 300_000);
  const normal = await measure(page, 3);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const slow = await measure(page, 3);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`the start page with 3 600 events, median ms, normal / CPU 4x slower:\n${Object.keys(normal).map((k) => `${k}: ${normal[k]} / ${slow[k]}`).join('\n')}`);
  test.info().annotations.push({ type: 'measured', description: JSON.stringify({ normal, slow }) });
  for (const [flow, [fast, slower]] of Object.entries(LIMITS)) {
    expect.soft(normal[flow], flow).toBeLessThan(fast);
    expect.soft(slow[flow], `${flow}, 4x`).toBeLessThan(slower);
  }
});
