// An event that ends after midnight (issue 172, docs/planning.md, "Ending after midnight"), through what the calendar
// does with one: the mutators, a sheet's import, a calendar file's, the feed others subscribe to, the rooms and a kiosk.
// The dates are written out, so the tests say the same whatever the clock is.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { eventsFromIcs, eventsFromSheet, type MutatorCtx } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';
import { plannedHere } from '../../src/kiosk-guest.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const vigil = { id: 'e1', title: 'Nattvaka', date: '2027-01-03', time: '23:30', endDate: '2027-01-04', endTime: '00:30', at: 1 };

/** An organisation's database in memory with `events` in it. */
async function seeded(...events: (Partial<typeof vigil> & { id: string })[]) {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const o = { core, rows };
  for (const e of events) await runMutation(o, 'createEvent', { title: 'Händelse', date: '2027-01-03', at: 1, ...e }, admin);
  const view = <T>(name: string, args: unknown) => core.view<T>(name, args, async (sql, params) => rows(sql, params));
  const when = async (id = 'e1') => {
    const e = await view<typeof vigil>('eventView', { id });
    return [e.date, e.time, e.endDate, e.endTime];
  };
  return { o, view, when, change: (name: 'updateEvent' | 'updatePresentation' | 'setEventRooms' | 'createRoom' | 'createPresentationForEvent', args: object) => runMutation(o, name, args, admin) };
}

describe('a change to an event', () => {
  it('gives an event whose start is moved late the end an hour later, the day after', async () => {
    const c = await seeded({ id: 'e1', time: '11:00', endTime: '12:00' });

    await c.change('updateEvent', { id: 'e1', time: '23:30', at: 2 });

    expect(await c.when()).toEqual(['2027-01-03', '23:30', '2027-01-04', '00:30']);
  });

  it('gives an end typed after midnight the day after', async () => {
    const c = await seeded({ id: 'e1', time: '22:00', endTime: '23:00' });

    await c.change('updateEvent', { id: 'e1', endTime: '01:00', at: 2 });

    expect(await c.when()).toEqual(['2027-01-03', '22:00', '2027-01-04', '01:00']);
  });

  it('takes the day after away when the end is before midnight again', async () => {
    const c = await seeded(vigil);

    await c.change('updateEvent', { id: 'e1', endTime: '23:45', at: 2 });

    expect(await c.when()).toEqual(['2027-01-03', '23:30', null, '23:45']);
  });

  it('leaves an event stored with its end before its start as it is when its title changes', async () => {
    const c = await seeded({ id: 'e1', time: '22:00', endTime: '01:00' });

    await c.change('updateEvent', { id: 'e1', title: 'Nattvandring', at: 2 });

    expect(await c.when()).toEqual(['2027-01-03', '22:00', null, '01:00']);
  });

  it('moves the end with the date its presentation is given', async () => {
    const c = await seeded(vigil);
    await c.change('createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Nattvaka', at: 2 });

    await c.change('updatePresentation', { id: 'p1', eventDate: '2027-01-10' });

    expect(await c.when()).toEqual(['2027-01-10', '23:30', '2027-01-11', '00:30']);
  });
});

describe("a sheet's import", () => {
  const read = (cell: string) => eventsFromSheet([['Datum och tid', 'Samling'], [cell, 'Nattvaka']], { today: '2026-12-28', members: [], newId: () => 'e1' });

  it('gives an end after midnight the day after', () => {
    expect(read('2027-01-03 kl 23.30-00.30').events).toMatchObject([{ date: '2027-01-03', time: '23:30', endDate: '2027-01-04', endTime: '00:30' }]);
  });

  it('leaves out, and names, a row that ends almost a day later', () => {
    expect(read('2027-01-03 kl 11-10')).toEqual({ events: [], skipped: [{ row: 2, text: '2027-01-03 kl 11-10 · Nattvaka' }] });
  });
});

describe("a calendar file's import", () => {
  it('gives an event past midnight its end the day after, on the night the clocks go forward too', () => {
    const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'DTSTART:20270327T223000Z', 'DTEND:20270328T013000Z', 'SUMMARY:Nattvaka', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');

    const { events } = eventsFromIcs(ics, { today: '2027-01-02', zone: 'Europe/Stockholm' });

    expect(events).toMatchObject([{ date: '2027-03-27', time: '23:30', endDate: '2027-03-28', endTime: '03:30' }]);
  });
});

describe('the feed others subscribe to', () => {
  /** The start and the end the feed gives an event on `date` from 23:30 to 03:30. */
  async function night(date: string, endDate: string) {
    const c = await seeded({ id: 'e1', date, time: '23:30', endDate, endTime: '03:30' });
    const text = await c.view<string>('calendarFeedView', { orgName: 'Kyrkan', scope: 'all', now: Date.UTC(2027, 0, 2) });
    return [/DTSTART:(\S+)/.exec(text)?.[1], /DTEND:(\S+)/.exec(text)?.[1]];
  }

  it('ends the event the day after', async () => {
    expect(await night('2027-01-03', '2027-01-04')).toEqual(['20270103T223000Z', '20270104T023000Z']);
  });

  it('ends it by the clock on the nights the clocks change', async () => {
    expect([await night('2027-03-27', '2027-03-28'), await night('2027-10-30', '2027-10-31')]).toEqual([
      ['20270327T223000Z', '20270328T013000Z'],
      ['20271030T213000Z', '20271031T023000Z'],
    ]);
  });
});

describe('a room', () => {
  /** The events that clash with the vigil over one in its room the day after, from `time` to `endTime`. */
  async function clashes(time: string, endTime: string) {
    const c = await seeded(vigil, { id: 'e2', date: '2027-01-04', time, endTime });
    await c.change('createRoom', { id: 'k', name: 'Kyrksalen', at: 1 });
    for (const eventId of ['e1', 'e2']) await c.change('setEventRooms', { eventId, roomIds: ['k'], at: 2 });
    const ids = async (eventId: string) => (await c.view<{ eventId: string }[]>('roomClashesView', { eventId })).map((x) => x.eventId);
    return [await ids('e1'), await ids('e2')];
  }

  it('is taken until the event ends the day after, seen from either event', async () => {
    expect(await clashes('00:15', '01:00')).toEqual([['e2'], ['e1']]);
  });

  it('is free from when it ends', async () => {
    expect(await clashes('00:30', '01:00')).toEqual([[], []]);
  });
});

describe('a kiosk', () => {
  it('has the event planned until it ends the day after', () => {
    const row = { id: 'e1', title: 'Nattvaka', date: '2027-01-03', time: '23:30', end_date: '2027-01-04', end_time: '00:30', presentation_id: 'p1', presentation_name: 'Nattvaka' };

    const planned = ['2027-01-03T23:45:00+01:00', '2027-01-04T00:15:00+01:00', '2027-01-04T00:30:00+01:00'].map((t) => plannedHere([row], 'Europe/Stockholm', Date.parse(t))?.eventId ?? null);

    expect(planned).toEqual(['e1', 'e1', null]);
  });
});
