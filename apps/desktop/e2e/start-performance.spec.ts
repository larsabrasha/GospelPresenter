// How quickly the start page answers with a large church (docs/performance.md, "The start page"): 3 600 events, two a
// day over seven years, 1 000 of them coming, each with seven fields, a room and a calendar, a third with a
// presentation. Lista, Tabell and Vecka, each opened, searched, filtered and changed from another device.
import { test, type Page } from '@playwright/test';
import { type Desktop, launch } from './apps.ts';
import { setUpHost } from './flows.ts';
import { measuredTwice, median, middle, pageHelpers, push, timed, waitFor } from './timing.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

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
          // The first key reads every event, the past too; the rest are the same events filtered. Only past ones are
          // searched for first: what is to come stands over them and is there already. Widened to today's second event,
          // as the first has had its title changed in the view before.
          ['search first key', `gpGo(() => gpHas('e1239'), () => gpType('gudstjänst 123'))`],
          ['search narrows', `gpGo(() => !gpHas('e1239') && gpHas('e1234'), () => gpType('gudstjänst 1234'))`],
          ['search widens', `gpGo(() => gpHas('e${PAST + 1}'), () => gpType('g'))`],
          ['search emptied', `gpGo(() => gpHas('${FIRST}') && !gpText('Idag och framåt'), () => gpType(''))`],
          // Visa tidigare reads all that has been and draws four weeks of it, 56 events; the next press only draws. Five
          // weeks back is among the second's, whatever day it is.
          ['Visa tidigare', `gpGo(() => gpText('Dölj tidigare'), () => gpClick('Visa tidigare'))`],
          ['Visa tidigare again', `gpGo(() => gpHas('e${PAST - 70}'), () => gpClick('Visa tidigare'))`],
          ['Dölj tidigare', `gpGo(() => !gpText('Dölj tidigare'), () => gpClick('Dölj tidigare'))`],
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
      // Today's evening event, which every view shows (tomorrow's is next week's on a Sunday, and Vecka has it not).
      await page.evaluate(() => document.querySelector<HTMLElement>('a[href="/calendar/e2601"]')!.click());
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
  'list: Visa tidigare': [300, 500],
  'list: Visa tidigare again': [200, 400],
  'list: Dölj tidigare': [100, 200],
  'list: filter on': [100, 200],
  'list: filter off': [100, 200],
  'list: a change synced': [200, 300],
  'table: opened': [300, 500],
  'table: search first key': [400, 800],
  'table: search narrows': [100, 200],
  'table: search widens': [100, 300],
  'table: search emptied': [200, 500],
  'table: Visa tidigare': [400, 800],
  'table: Visa tidigare again': [300, 800],
  'table: Dölj tidigare': [200, 400],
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
  const { normal, slow } = await measuredTwice(page, 'the start page with 3 600 events', LIMITS, () => measure(page, 3));
  test.info().annotations.push({ type: 'measured', description: JSON.stringify({ normal, slow }) });
});
