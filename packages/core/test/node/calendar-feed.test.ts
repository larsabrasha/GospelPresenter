// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own link holds the church's events, or the ones they
// are in, with what they see signed in; the public link holds the events that are Publik, and only what may be shown.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { publicCalendarPath, type MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';
import { icsEscape, icsFold } from '../../src/ics.ts';

const superAdmin: MutatorCtx = { userId: 's', role: 'superAdmin', now: 1000 };
/** 2026-12-03 12:00 UTC. */
const NOW = Date.UTC(2026, 11, 3, 12);

/** An organisation's database in memory, migrated by the core, and a core over it. */
function org(): MutationDb & { feed: (args: object) => Promise<string> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, feed: (args) => core.view<string>('calendarFeedView', { orgName: 'Kyrkan', now: NOW, ...args }, async (sql, params) => rows(sql, params)) };
}

const event = (id: string, title: string, more: object = {}) => ['createEvent', { id, title, date: '2026-12-06', time: '11:00', endTime: '12:00', at: 1, ...more }] as const;

/** The events of a feed, each as its unfolded properties by name. */
function eventsOf(ics: string): Record<string, string>[] {
  const lines = ics.replace(/\r\n /g, '').split('\r\n');
  const out: Record<string, string>[] = [];
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') out.push({});
    else if (out.length && line !== 'END:VEVENT' && line.includes(':')) out.at(-1)![line.slice(0, line.indexOf(':'))] = line.slice(line.indexOf(':') + 1);
  }
  return out;
}

/** An organisation with `mutations` made, each by a Superadmin, who may make them all. */
async function seeded(...mutations: (readonly [string, object])[]) {
  const o = org();
  for (const [name, args] of mutations) await runMutation(o, name, args, superAdmin);
  return o;
}

describe('calendar feed', () => {
  it('holds only the events where a field holds the member as a person, for a link of their own', async () => {
    const o = await seeded(
      event('e1', 'Gudstjänst'),
      ['addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ person: 'anna', name: 'Anna Ek' }] }],
      event('e2', 'Fika'),
      ['addEventField', { id: 'f2', eventId: 'e2', name: 'Kaffe', entries: [{ text: 'Anna Ek' }] }],
    );

    const feed = await o.feed({ scope: 'mine', userId: 'anna' });

    expect(eventsOf(feed).map((e) => e.SUMMARY)).toEqual(['Gudstjänst']);
  });

  it('holds every event but the templates and the trash, for a link to all', async () => {
    const o = await seeded(event('e1', 'Gudstjänst'), event('e2', 'Fika'), ['trashEvent', { id: 'e2', at: 2 }], ['createEvent', { id: 't1', title: 'Mall', date: null, isTemplate: true, at: 1 }]);

    const feed = await o.feed({ scope: 'all' });

    expect(eventsOf(feed).map((e) => e.SUMMARY)).toEqual(['Gudstjänst']);
  });

  it('holds only the events that are Publik, for the public link', async () => {
    const o = await seeded(event('e1', 'Gudstjänst', { visibility: 'shown' }), event('e2', 'Styrelsemöte'));

    const feed = await o.feed({ scope: 'public' });

    expect(eventsOf(feed).map((e) => e.SUMMARY)).toEqual(['Gudstjänst']);
  });

  it('shows the public no field, note or link into the app', async () => {
    const o = await seeded(
      event('e1', 'Gudstjänst', { visibility: 'shown', description: 'Kyrkkaffe efteråt', note: 'Nyckeln hos Per' }),
      ['addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ person: 'anna', name: 'Anna Ek' }] }],
    );

    const [e] = eventsOf(await o.feed({ scope: 'public', baseUrl: 'https://app.example.org' }));

    expect([e!.DESCRIPTION, e!.URL]).toEqual(['Kyrkkaffe efteråt', undefined]);
  });

  it('describes a member the event, who takes part, its running order and its note, and links it in the app', async () => {
    const o = await seeded(
      event('e1', 'Gudstjänst', { description: 'Nattvard', note: 'Nyckeln hos Per' }),
      ['addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ person: 'anna', name: 'Anna Ek' }] }],
      ['addEventField', { id: 'f2', eventId: 'e1', name: 'Ljud' }],
      ['createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }],
      ['addHeaderToPresentation', { itemId: 'h1', presentationId: 'p1', title: 'Inledning' }],
    );

    const [e] = eventsOf(await o.feed({ scope: 'all', baseUrl: 'https://app.example.org/' }));

    expect(e!.DESCRIPTION).toBe(
      'Nattvard\\n\\nMedverkande:\\nPredikan: Anna Ek\\nLjud: –\\n\\nProgram:\\n— Inledning —\\n\\nAnteckning:\\nNyckeln hos Per\\n\\nhttps://app.example.org/calendar/e1',
    );
  });

  it('writes its own words in English when the link was made in English', async () => {
    const o = await seeded(event('e1', 'Service'), ['addEventField', { id: 'f1', eventId: 'e1', name: 'Sermon' }]);

    const [e] = eventsOf(await o.feed({ scope: 'all', language: 'en' }));

    expect(e!.DESCRIPTION).toBe('Participants:\\nSermon: –');
  });

  it("shows a member a rental's renter while the church has Uthyrning on", async () => {
    const o = await seeded(['setRentals', { on: true }], event('e1', 'Bröllop'));
    await runMutation(o, 'setEventRental', { id: 'e1', renter: 'Familjen Berg', contact: '070-123 45 67', at: 2 }, superAdmin);

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect(e!.DESCRIPTION).toBe('Uthyrning:\\nHyresgäst: Familjen Berg\\n070-123 45 67');
  });

  it("leaves a renter out while the church has Uthyrning off", async () => {
    const o = await seeded(['setRentals', { on: true }], event('e1', 'Bröllop'));
    await runMutation(o, 'setEventRental', { id: 'e1', renter: 'Familjen Berg', at: 2 }, superAdmin);
    await runMutation(o, 'setRentals', { on: false }, superAdmin);

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect(e!.DESCRIPTION).toBeUndefined();
  });

  it('reaches 30 days back and no further', async () => {
    const o = await seeded(event('e1', 'Förra månaden', { date: '2026-11-04' }), event('e2', 'För länge sedan', { date: '2026-11-02' }));

    const feed = await o.feed({ scope: 'all' });

    expect(eventsOf(feed).map((e) => e.SUMMARY)).toEqual(['Förra månaden']);
  });

  it('gives an event its rooms and place as where it is', async () => {
    const o = await seeded(
      ['createRoom', { id: 'K', name: 'Kyrksalen', at: 1 }],
      event('e1', 'Gudstjänst', { place: 'och på Zoom' }),
      ['setEventRooms', { eventId: 'e1', roomIds: ['K'], at: 1 }],
    );

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect(e!.LOCATION).toBe('Kyrksalen\\, och på Zoom');
  });

  it("gives a winter's wall clock in Stockholm as UTC, an hour behind, while the church has chosen no zone", async () => {
    const o = await seeded(event('e1', 'Gudstjänst'));

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect([e!.DTSTART, e!.DTEND]).toEqual(['20261206T100000Z', '20261206T110000Z']);
  });

  it("gives a summer's wall clock in Stockholm as UTC, two hours behind", async () => {
    const o = await seeded(event('e1', 'Gudstjänst', { date: '2027-06-06' }));

    const [e] = eventsOf(await o.feed({ scope: 'all', now: Date.UTC(2027, 5, 1) }));

    expect(e!.DTSTART).toBe('20270606T090000Z');
  });

  it("gives the wall clock in the zone the church chose", async () => {
    const o = await seeded(['setTimeZone', { zone: 'America/Chicago' }], event('e1', 'Service'));

    const feed = await o.feed({ scope: 'all' });

    expect([eventsOf(feed)[0]!.DTSTART, feed.includes('\r\nX-WR-TIMEZONE:America/Chicago\r\n')]).toEqual(['20261206T170000Z', true]);
  });

  it('makes an event without a time all day, up to the day after its last', async () => {
    const o = await seeded(event('e1', 'Bönedag', { time: null, endTime: null, endDate: '2026-12-07' }));

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect([e!['DTSTART;VALUE=DATE'], e!['DTEND;VALUE=DATE']]).toEqual(['20261206', '20261208']);
  });

  it('gives a start without an end an hour', async () => {
    const o = await seeded(event('e1', 'Gudstjänst', { time: '23:30', endTime: null }));

    const [e] = eventsOf(await o.feed({ scope: 'all' }));

    expect([e!.DTSTART, e!.DTEND]).toEqual(['20261206T223000Z', '20261206T233000Z']);
  });

  it("names a member's own events after the church and theirs", async () => {
    const o = org();

    const feed = await o.feed({ scope: 'mine', userId: 'anna' });

    expect(feed).toContain('\r\nX-WR-CALNAME:Kyrkan (mina)\r\n');
  });

  it('refuses a scope it does not know', async () => {
    const o = org();

    await expect(o.feed({ scope: 'everything' })).rejects.toMatchObject({ code: 'invalid-args' });
  });
});

describe('iCal text', () => {
  it('escapes what a text value may not hold', () => {
    const text = icsEscape('A;B,C\\D\nE');

    expect(text).toBe('A\\;B\\,C\\\\D\\nE');
  });

  it('folds a long line at 75 octets without splitting a character', () => {
    const line = `SUMMARY:${'å'.repeat(40)}`;

    const folded = icsFold(line);

    expect(folded.split('\r\n ').map((p) => Buffer.byteLength(p))).toEqual([74, 14]);
  });
});

describe("the public link's address", () => {
  it("names the church plainly before the secret", () => {
    const path = publicCalendarPath('Filadelfia Församling, Örebro', 'k7Qx9mP2aB4wZr1T');

    expect(path).toBe('/cal/filadelfia-forsamling-orebro-k7Qx9mP2aB4wZr1T.ics');
  });

  it('is the secret alone when nothing of the name is left', () => {
    const path = publicCalendarPath('— ✝ —', 'k7Qx9mP2aB4wZr1T');

    expect(path).toBe('/cal/k7Qx9mP2aB4wZr1T.ics');
  });
});
