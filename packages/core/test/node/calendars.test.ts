// Calendars (docs/calendars.md): an event is in one of the church's calendars, which an Admin keeps; a calendar
// removed moves its events to another; a calendar link holds the calendars it names.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const user: MutatorCtx = { userId: 'u', role: 'user', now: 1000 };
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
/** 2026-12-03 12:00 UTC. */
const NOW = Date.UTC(2026, 11, 3, 12);

type Calendar = { id: string; name: string; color: number; events: number };

/** An organisation's database in memory, migrated by the core, and a core over it. */
function org(): MutationDb & { view: <T>(name: string, args: unknown) => Promise<T> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, view: (name, args) => core.view(name, args, async (sql, params) => rows(sql, params)) };
}

/** An organisation with `mutations` made by an Admin. */
async function seeded(...mutations: (readonly [string, object])[]) {
  const o = org();
  for (const [name, args] of mutations) await runMutation(o, name, args, admin);
  return o;
}

const event = (id: string, more: object = {}) => ['createEvent', { id, title: id, date: '2026-12-06', time: '11:00', at: 1, ...more }] as const;
const calendar = (id: string, name: string, color = 1) => ['createCalendar', { id, name, color, at: 1 }] as const;
const template = (id: string, more: object = {}) => ['createEvent', { id, title: id, date: null, isTemplate: true, at: 1, ...more }] as const;

const calendarOf = async (o: ReturnType<typeof org>, id: string) => (await o.view<{ calendarId: string | null }>('eventView', { id })).calendarId;
const feedTitles = async (o: ReturnType<typeof org>, args: object) => {
  const ics = await o.view<string>('calendarFeedView', { orgName: 'Kyrkan', now: NOW, scope: 'all', ...args });
  return [...ics.matchAll(/^SUMMARY:(.*)$/gm)].map((m) => m[1]!.trim());
};

describe('calendars', () => {
  it('starts every church with one calendar, Kalender, which a new event goes in', async () => {
    const o = await seeded(event('e1'));

    const calendars = await o.view<Calendar[]>('calendarsView', {});

    expect([calendars, await calendarOf(o, 'e1')]).toEqual([[{ id: 'calendar', name: 'Kalender', color: 0, events: 1 }], 'calendar']);
  });

  it('puts a new calendar last', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), calendar('c2', 'Barn och unga'));

    const names = (await o.view<Calendar[]>('calendarsView', {})).map((c) => c.name);

    expect(names).toEqual(['Kalender', 'Gudstjänster', 'Barn och unga']);
  });

  it('is kept by an Admin only', async () => {
    const o = org();

    await expect(runMutation(o, 'createCalendar', { id: 'c1', name: 'Gudstjänster', color: 1, at: 1 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('puts an event in the calendar it names', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), event('e1', { calendarId: 'c1' }));

    expect(await calendarOf(o, 'e1')).toBe('c1');
  });

  it("puts an event made from a template in the template's calendar", async () => {
    const o = await seeded(calendar('c1', 'Barn och unga'), template('t1', { calendarId: 'c1' }), event('e1', { template: 't1' }));

    expect(await calendarOf(o, 'e1')).toBe('c1');
  });

  it("puts an event in the calendar it names over its template's", async () => {
    const o = await seeded(calendar('c1', 'Barn och unga'), calendar('c2', 'Gudstjänster'), template('t1', { calendarId: 'c1' }), event('e1', { template: 't1', calendarId: 'c2' }));

    expect(await calendarOf(o, 'e1')).toBe('c2');
  });

  it('puts an event naming no calendar in the first, after the calendars are moved', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), ['moveCalendar', { id: 'c1', to: 0, at: 2 }], event('e1'));

    expect(await calendarOf(o, 'e1')).toBe('c1');
  });

  it('lets any member move an event to another calendar', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), event('e1'));

    await runMutation(o, 'updateEvent', { id: 'e1', calendarId: 'c1', at: 2 }, user);

    expect(await calendarOf(o, 'e1')).toBe('c1');
  });

  it('leaves an event where it is when the calendar named is not there', async () => {
    const o = await seeded(event('e1'));

    await runMutation(o, 'updateEvent', { id: 'e1', calendarId: 'nowhere', at: 2 }, user);

    expect(await calendarOf(o, 'e1')).toBe('calendar');
  });

  it('moves a removed calendar\'s events, templates and trash to the calendar chosen', async () => {
    const o = await seeded(calendar('c1', 'Samlingar'), event('e1', { calendarId: 'c1' }), event('e2', { calendarId: 'c1' }), ['trashEvent', { id: 'e2', at: 2 }], template('t1', { calendarId: 'c1' }));

    await runMutation(o, 'deleteCalendar', { id: 'c1', moveTo: 'calendar', at: 3 }, admin);

    expect([await calendarOf(o, 'e1'), await calendarOf(o, 'e2'), await calendarOf(o, 't1'), (await o.view<Calendar[]>('calendarsView', {})).map((c) => c.id)]).toEqual([
      'calendar',
      'calendar',
      'calendar',
      ['calendar'],
    ]);
  });

  it('puts an event in the calendar a removed one went to, when a device named the removed one', async () => {
    const o = await seeded(calendar('c1', 'Samlingar'), event('e1'), ['deleteCalendar', { id: 'c1', moveTo: 'calendar', at: 2 }], calendar('c2', 'Gudstjänster'));

    await runMutation(o, 'updateEvent', { id: 'e1', calendarId: 'c1', at: 3 }, user);

    expect(await calendarOf(o, 'e1')).toBe('calendar');
  });

  it('keeps the last calendar: there is none to move its events to', async () => {
    const o = org();

    await expect(runMutation(o, 'deleteCalendar', { id: 'calendar', moveTo: 'calendar', at: 2 }, admin)).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('refuses to move a removed calendar\'s events to a calendar that does not exist', async () => {
    const o = await seeded(calendar('c1', 'Samlingar'));

    const run = runMutation(o, 'deleteCalendar', { id: 'c1', moveTo: 'gone', at: 2 }, admin);

    await expect(run).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('keeps an event with no calendar in the one that was first, when the calendars are moved', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), event('e1'));
    o.rows("UPDATE events SET calendar_id = NULL WHERE id = 'e1'", []);

    await runMutation(o, 'moveCalendar', { id: 'c1', to: 0, at: 2 }, admin);

    expect(await calendarOf(o, 'e1')).toBe('calendar');
  });

  it('moves an event with no calendar with the first one, when that is removed', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), calendar('c2', 'Barn och unga'), event('e1'));
    o.rows("UPDATE events SET calendar_id = NULL WHERE id = 'e1'", []);

    await runMutation(o, 'deleteCalendar', { id: 'calendar', moveTo: 'c2', at: 2 }, admin);

    expect(await calendarOf(o, 'e1')).toBe('c2');
  });

  it('counts the events in each calendar, not the templates or the trash', async () => {
    const o = await seeded(calendar('c1', 'Gudstjänster'), event('e1', { calendarId: 'c1' }), event('e2', { calendarId: 'c1' }), ['trashEvent', { id: 'e2', at: 2 }], template('t1', { calendarId: 'c1' }));

    const counts = (await o.view<Calendar[]>('calendarsView', {})).map((c) => [c.id, c.events]);

    expect(counts).toEqual([
      ['calendar', 0],
      ['c1', 1],
    ]);
  });
});

describe('calendar feed and calendars', () => {
  it('holds only the events in the calendars a link names', async () => {
    const o = await seeded(calendar('c1', 'Barn och unga'), event('Gudstjänst'), event('Tonår', { calendarId: 'c1' }));

    expect(await feedTitles(o, { calendars: ['c1'] })).toEqual(['Tonår']);
  });

  it('holds every calendar for a link naming none', async () => {
    const o = await seeded(calendar('c1', 'Barn och unga'), event('Gudstjänst'), event('Tonår', { calendarId: 'c1' }));

    expect(await feedTitles(o, { calendars: null })).toEqual(['Gudstjänst', 'Tonår']);
  });

  it('holds the calendar a removed one went to, for a link that named the removed one', async () => {
    const o = await seeded(calendar('c1', 'Samlingar'), calendar('c2', 'Gudstjänster'), event('Café', { calendarId: 'c1' }), ['deleteCalendar', { id: 'c1', moveTo: 'c2', at: 2 }]);

    expect(await feedTitles(o, { calendars: ['c1'] })).toEqual(['Café']);
  });

  it('holds only the public events of the calendars named, for the public link', async () => {
    const o = await seeded(calendar('c1', 'Barn och unga'), event('Gudstjänst', { visibility: 'shown' }), event('Tonår', { calendarId: 'c1', visibility: 'shown' }), event('Ledarmöte', { calendarId: 'c1' }));

    expect(await feedTitles(o, { scope: 'public', calendars: ['c1'] })).toEqual(['Tonår']);
  });

  it("names each event's calendar as its category while the church has two", async () => {
    const one = await seeded(event('e1'));
    const two = await seeded(calendar('c1', 'Barn och unga'), event('e1', { calendarId: 'c1' }));

    const categories = async (o: ReturnType<typeof org>) => /CATEGORIES:(.*)\r/.exec(await o.view<string>('calendarFeedView', { orgName: 'Kyrkan', now: NOW, scope: 'all' }))?.[1] ?? null;

    expect([await categories(one), await categories(two)]).toEqual([null, 'Barn och unga']);
  });
});
