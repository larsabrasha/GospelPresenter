// A church with events behind it and ahead, for the tests of Visa tidigare (earlier.spec.ts, earlier-table.spec.ts),
// and what they look for and press on the start page.
import type { Locator, Page } from '@playwright/test';
import type { Desktop } from './apps.ts';
import { openPresentations, setUpHost } from './flows.ts';
import { push } from './timing.ts';

/** The date `days` from today, `YYYY-MM-DD`. */
const fromToday = (days: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toLocaleDateString('sv-SE');
};
/** Day `weekday` (0 Monday) of the week `weeks` from this one. */
export const inWeek = (weeks: number, weekday: number) => fromToday(weeks * 7 + weekday - ((new Date().getDay() + 6) % 7));

interface Seed {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  /** Its fields, by name, each with a name in it. */
  fields?: Record<string, string>;
  place?: string;
  presentation?: boolean;
}

/** The events of another device, and the start page open. */
export async function seed(page: Page, events: Seed[]) {
  const at = Date.now();
  const mutations = events.flatMap(({ fields = {}, presentation, ...e }) => [
    { name: 'createEvent', args: { ...e, time: '11:00', at } },
    ...Object.entries(fields).map(([name, text], i) => ({ name: 'addEventField', args: { id: `${e.id}-${i}`, eventId: e.id, name, entries: [{ text }] } })),
    ...(presentation ? [{ name: 'createPresentationForEvent', args: { eventId: e.id, presentationId: `p-${e.id}`, name: e.title, at } }] : []),
  ]);
  await push(page, mutations, `earlier-${at}`);
  await openPresentations(page);
}

/** A host set up as a church with `events`, its start page open in Lista, in a window of `size`. */
export async function churchWith(host: Desktop, events: Seed[], size = { width: 1280, height: 860 }): Promise<Page> {
  await setUpHost(host);
  await host.page.setViewportSize(size);
  await seed(host.page, events);
  return host.page;
}

/** `days` days from today on, an event each, "Kommande 0" today's. */
export const coming = (days: number): Seed[] => Array.from({ length: days }, (_, i) => ({ id: `k${i}`, title: `Kommande ${i}`, date: fromToday(i) }));
/** An event on the Sunday of each of the last ten weeks but the third, the nearest "Förra 1". */
export const PAST: Seed[] = [1, 2, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: `f${n}`, title: `Förra ${n}`, date: inWeek(-n, 6) }));

export const more = (page: Page) => page.getByRole('button', { name: 'Visa tidigare' });
export const hide = (page: Page) => page.getByRole('button', { name: 'Dölj tidigare' });
export const row = (page: Page, title: string) => page.getByRole('link', { name: new RegExp(`^${title}(?!\\d)`) }).first();
/** The earlier events' rows shown, in their order. */
export const old = (page: Page) => page.getByRole('link', { name: /^Förra \d+/ });
/** Where it stands in the window; no scrolling, as a click of Playwright's may. */
export const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);
export const press = (l: Locator) => l.evaluate((el) => (el as HTMLElement).click());
