// The planning in an export zip of format 10 (Lars, 2026-12-20: the backups lacked it): calendars, rooms, events and
// their fields, the histories and the subscriptions written into an organisation as the other rows are, on each adapter.
import { describe, expect, it } from 'vitest';
import { LEGACY_TABLES, type LegacyRows } from '@gp/core';
import { api } from './harness.ts';
import { adapters, syncFixture } from './sync-fixture.ts';

function rows(over: Partial<LegacyRows> = {}): LegacyRows {
  return { ...(Object.fromEntries(LEGACY_TABLES.map((t) => [t, []])) as unknown as LegacyRows), ...over };
}

const presentation = {
  id: 'pres-1',
  name: 'Gudstjänst',
  event_date: '2026-12-20',
  deleted_at: null,
  theme_id: null,
  is_template: 0,
  weekday: null,
  time: '11:00',
  location: null,
  last_used_at: null,
  description: null,
  updated_at: 1,
};
const calendar = { id: 'cal-2', name: 'Uthyrning', color: 3, sort: 1, moved_to: null, updated_at: 7 };
const room = { id: 'room-1', name: 'Kyrksalen', updated_at: 7 };
const event = {
  id: 'ev-1',
  title: 'Gudstjänst',
  date: '2026-12-20',
  time: '11:00',
  end_date: null,
  end_time: null,
  place: null,
  description: null,
  visibility: 'hidden',
  busy_word: null,
  presentation_id: 'pres-1',
  is_template: 0,
  deleted_at: null,
  updated_at: 7,
  note: 'Kaffe efteråt',
  renter: null,
  renter_contact: null,
  weekday: null,
  calendar_id: 'cal-2',
};
const field = { id: 'f-1', event_id: 'ev-1', name: 'Predikant', sort: 0, entries: '[]' };
const eventRoom = { id: 'er-1', event_id: 'ev-1', room_id: 'room-1' };
const subscription = { id: 'sub-1', name: 'Grannkyrkan', url: 'https://example.com/cal.ics', color: 2, fetched_at: null, error: null, updated_at: 7 };
const subscribed = { id: 'se-1', subscription_id: 'sub-1', title: 'Konsert', date: '2026-12-21', time: null, end_date: null, end_time: null, place: null, description: null };
const planning = rows({
  presentations: [presentation],
  calendars: [calendar],
  rooms: [room],
  events: [event],
  event_fields: [field],
  event_rooms: [eventRoom],
  calendar_subscriptions: [subscription],
  subscribed_events: [subscribed],
});

describe.each(adapters)('%s adapter: the planning in an import', (adapterName) => {
  const fx = syncFixture(adapterName);
  const send = (body: unknown) => api<{ error?: string; detail?: string }>(fx.h, 'POST', '/api/import/legacy', { user: 'alice', org: fx.org, body });
  const ids = (xs: Record<string, unknown>[]) => xs.map((x) => x.id).toSorted();

  it('writes the calendars, rooms, events and subscriptions, and a device pulls them', async () => {
    const r = await send(planning);
    await fx.bob.client.pull();
    const dump = await fx.bob.client.dump();

    expect(r.status).toBe(200);
    expect([dump.rooms, dump.event_fields, dump.event_rooms, dump.calendar_subscriptions, dump.subscribed_events].map(ids)).toEqual([
      ['room-1'],
      ['f-1'],
      ['er-1'],
      ['sub-1'],
      ['se-1'],
    ]);
    expect(dump.events.map((e) => [e.id, e.calendar_id, e.note])).toEqual([['ev-1', 'cal-2', 'Kaffe efteråt']]);
    expect(ids(dump.calendars)).toEqual(['cal-2', 'calendar']);
  });

  it('gives a dated presentation no second event when the zip has its event', async () => {
    await send(planning);

    expect((await fx.server()).tables.events.filter((e) => e.presentation_id === 'pres-1').map((e) => e.id)).toEqual(['ev-1']);
  });

  it('makes the importing admin the author of the event and presentation versions', async () => {
    const eventVersion = { id: 'ev-v1', event_id: 'ev-1', user_id: 'someone-gone', created_at: 5, data: '{}' };
    const presentationVersion = { id: 'p-v1', presentation_id: 'pres-1', user_id: 'someone-gone', created_at: 5, data: '{}' };

    await send({ ...planning, event_versions: [eventVersion], presentation_versions: [presentationVersion] });
    const t = (await fx.server()).tables;

    expect([t.event_versions.map((v) => v.user_id), t.presentation_versions.map((v) => v.user_id)]).toEqual([['alice'], ['alice']]);
  });

  it('takes the name and colour of the first calendar when it was never changed here', async () => {
    const first = { id: 'calendar', name: 'Församlingen', color: 5, sort: 0, moved_to: null, updated_at: 9 };

    await send(rows({ calendars: [first] }));

    expect((await fx.server()).tables.calendars.find((c) => c.id === 'calendar')).toEqual(first);
  });

  it('keeps a calendar changed here when the zip is imported again', async () => {
    await send(rows({ calendars: [calendar] }));

    await send(rows({ calendars: [{ ...calendar, name: 'Ett annat namn' }] }));

    expect((await fx.server()).tables.calendars.find((c) => c.id === 'cal-2')?.name).toBe('Uthyrning');
  });
});
