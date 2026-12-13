// Subscribed calendars (docs/calendars.md, "Subscriptions"): an Admin keeps them, the server writes their events once a
// day, and the start page's views show those beside the church's own.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';
import { dueSubscriptions, readSubscription, storeSubscriptionFetch } from '../../src/subscriptions.ts';
import { dayIn } from '../../src/time-zone.ts';

const user: MutatorCtx = { userId: 'u', role: 'user', now: 1000 };
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const DAY = 86_400_000;
/** 2026-12-13 12:00 UTC. */
const NOW = Date.UTC(2026, 11, 13, 12);
const URL_A = 'https://calendar.example/holidays.ics';

type Subscription = { id: string; name: string; url: string; color: number; fetchedAt: number | null; error: string | null; events: number };
type Row = { id: string; title: string; date: string; calendarId: string; subscribed?: boolean };

function org(): MutationDb & { view: <T>(name: string, args: unknown) => Promise<T>; sql: (s: string, p: unknown[]) => Promise<Rows> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const sql = async (s: string, p: unknown[]) => rows(s, p);
  return { core, rows, sql, view: (name, args) => core.view(name, args, sql) };
}

async function subscribed(url = URL_A) {
  const o = org();
  await runMutation(o, 'createCalendarSubscription', { id: 's1', name: 'Helgdagar', url, color: 4, at: 1 }, admin);
  return o;
}

/** A calendar file of whole-day events, each `[uid, date, title]`. */
const ics = (...events: [string, string, string][]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap(([uid, d, title]) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART;VALUE=DATE:${d.replaceAll('-', '')}`, `SUMMARY:${title}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

const CHRISTMAS = ['xmas', '2026-12-25', 'Juldagen'] as const;
const NEW_YEAR = ['ny', '2027-01-01', 'Nyårsdagen'] as const;

/** A fetch of `s1` at `now` that gave `got`, read as the server reads it (Stockholm's zone) and written. */
const store = (o: ReturnType<typeof org>, got: { text: string } | { error: 'unreachable' }, now = NOW, url = URL_A) =>
  storeSubscriptionFetch(o.sql, { id: 's1', url }, now, 'text' in got ? readSubscription(got.text, { today: dayIn('Europe/Stockholm', now), zone: 'Europe/Stockholm' }) : got);
const titles = async (o: ReturnType<typeof org>, args: object) => (await o.view<Row[]>('calendarListView', args)).map((r) => r.title);
const subscriptions = (o: ReturnType<typeof org>) => o.view<Subscription[]>('calendarSubscriptionsView', { today: '2026-12-13' });

describe('calendar subscriptions', () => {
  it('lets an Admin add a subscription, not yet fetched', async () => {
    const o = await subscribed();

    const list = await subscriptions(o);

    expect(list).toEqual([{ id: 's1', name: 'Helgdagar', url: URL_A, color: 4, fetchedAt: null, error: null, events: 0 }]);
  });

  it('refuses a subscription from a member who is not an Admin', async () => {
    const o = org();

    const made = runMutation(o, 'createCalendarSubscription', { id: 's1', name: 'Helgdagar', url: URL_A, color: 0, at: 1 }, user);

    await expect(made).rejects.toThrow(/forbidden|may not/);
  });

  it('refuses an address that is not a web address', async () => {
    const o = org();

    const made = runMutation(o, 'createCalendarSubscription', { id: 's1', name: 'Helgdagar', url: 'file:///etc/holidays.ics', color: 0, at: 1 }, admin);

    await expect(made).rejects.toThrow();
  });

  it('writes the events a fetch read', async () => {
    const o = await subscribed();

    await store(o, { text: ics([...CHRISTMAS], [...NEW_YEAR]) });

    expect(await titles(o, { today: '2026-12-13', subscribed: true })).toEqual(['Juldagen', 'Nyårsdagen']);
  });

  it('notes when a subscription was fetched', async () => {
    const o = await subscribed();

    await store(o, { text: ics([...CHRISTMAS]) });

    expect((await subscriptions(o))[0]!.fetchedAt).toBe(NOW);
  });

  it('shows the subscribed events only to a view that asks for them', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    const rows = await titles(o, { today: '2026-12-13' });

    expect(rows).toEqual([]);
  });

  it('puts the subscribed events among the church own, in order, in the subscription calendar', async () => {
    const o = await subscribed();
    await runMutation(o, 'createEvent', { id: 'e1', title: 'Julotta', date: '2026-12-25', time: '07:00', at: 1 }, admin);
    await runMutation(o, 'createEvent', { id: 'e2', title: 'Gudstjänst', date: '2026-12-20', time: '11:00', at: 1 }, admin);
    await store(o, { text: ics([...CHRISTMAS]) });

    const rows = await o.view<Row[]>('calendarListView', { today: '2026-12-13', subscribed: true });

    expect(rows.map((r) => [r.title, r.calendarId, r.subscribed ?? false])).toEqual([
      ['Gudstjänst', 'calendar', false],
      ['Juldagen', 's1', true],
      ['Julotta', 'calendar', false],
    ]);
  });

  it('shows a subscribed event in the week it falls in', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    const rows = await titles(o, { week: '2026-12-21', subscribed: true });

    expect(rows).toEqual(['Juldagen']);
  });

  it('removes a coming event the address no longer has', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS], [...NEW_YEAR]) });

    await store(o, { text: ics([...CHRISTMAS]) }, NOW + DAY);

    expect(await titles(o, { all: true, subscribed: true })).toEqual(['Juldagen']);
  });

  it('keeps a past event the address no longer has', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    await store(o, { text: ics([...NEW_YEAR]) }, Date.UTC(2026, 11, 28, 12));

    expect(await titles(o, { all: true, subscribed: true })).toEqual(['Juldagen', 'Nyårsdagen']);
  });

  it('sends the devices nothing for an event read the same as before', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });
    o.rows("CREATE TEMP TRIGGER watched AFTER UPDATE ON subscribed_events BEGIN SELECT RAISE(ABORT, 'changed'); END", []);

    const again = store(o, { text: ics([...CHRISTMAS]) }, NOW + DAY);

    await expect(again).resolves.toBeUndefined();
  });

  it('keeps what was read before when a fetch fails', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    await store(o, { error: 'unreachable' }, NOW + DAY);

    expect(await titles(o, { all: true, subscribed: true })).toEqual(['Juldagen']);
  });

  it('names what failed in a fetch', async () => {
    const o = await subscribed();

    await store(o, { error: 'unreachable' });

    expect((await subscriptions(o))[0]!.error).toBe('unreachable');
  });

  it('counts the coming events of a subscribed calendar apart from the church\'s', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    const counts = await o.view('eventCountsView', { today: '2026-12-13' });

    expect(counts).toEqual({ coming: 0, past: 0, subscribed: 1 });
  });

  it('names a text that is not a calendar', async () => {
    const o = await subscribed();

    await store(o, { text: '<html>Not found</html>' });

    expect((await subscriptions(o))[0]!.error).toBe('not-a-calendar');
  });

  it('writes nothing for a subscription whose address changed while it was fetched', async () => {
    const o = await subscribed();
    await runMutation(o, 'updateCalendarSubscription', { id: 's1', url: 'https://other.example/b.ics', at: 2 }, admin);

    await store(o, { text: ics([...CHRISTMAS]) });

    expect(await titles(o, { all: true, subscribed: true })).toEqual([]);
  });

  it('forgets the events of the address before when the address changes', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    await runMutation(o, 'updateCalendarSubscription', { id: 's1', url: 'https://other.example/b.ics', at: 2 }, admin);

    const [s] = await subscriptions(o);
    expect([s!.fetchedAt, await titles(o, { all: true, subscribed: true })]).toEqual([null, []]);
  });

  it('removes a subscription with its events', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    await runMutation(o, 'deleteCalendarSubscription', { id: 's1' }, admin);

    expect([await subscriptions(o), await titles(o, { all: true, subscribed: true })]).toEqual([[], []]);
  });

  it('is due when never fetched', async () => {
    const o = await subscribed();

    const due = await dueSubscriptions(o.sql, NOW);

    expect(due).toEqual([{ id: 's1', url: URL_A }]);
  });

  it('is due again a day after it was fetched, not before', async () => {
    const o = await subscribed();
    await store(o, { text: ics([...CHRISTMAS]) });

    const due = [(await dueSubscriptions(o.sql, NOW + DAY / 2)).length, (await dueSubscriptions(o.sql, NOW + DAY)).length];

    expect(due).toEqual([0, 1]);
  });
});
