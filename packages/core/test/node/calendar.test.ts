// The calendar (docs/planning.md): events and their fields, templates, the link to a presentation, the trash, and the
// views Kalender, an event's page and a person read.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { nextWeekday } from '../../src/calendar.ts';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';
import { orgMigrations } from '../../src/org-schema.ts';

const user: MutatorCtx = { userId: 'u', role: 'user', now: 1000 };
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const today = '2026-11-28';

/** An organisation's database in memory, migrated by the core, and a core over it. */
function org(): MutationDb & { db0: DatabaseSync; view: <T>(name: string, args: unknown) => Promise<T> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { db0, core, rows, view: (name, args) => core.view(name, args, async (sql, params) => rows(sql, params)) };
}

const sunday = { id: 'e1', title: 'Gudstjänst', date: '2026-11-29', time: '11:00', at: 1 };
type Row = { id: string; title: string; filled: { name: string; text: string }[]; missing: number; presentation: { id: string; name: string } | null };

describe('events', () => {
  it('lists a coming event in Lista', async () => {
    const o = org();

    await runMutation(o, 'createEvent', sunday, user);

    expect((await o.view<Row[]>('calendarListView', { today })).map((e) => e.title)).toEqual(['Gudstjänst']);
  });

  it('keeps a past event out of Lista until the past is asked for', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, date: '2026-11-01' }, user);

    const coming = await o.view<Row[]>('calendarListView', { today });
    const past = await o.view<Row[]>('calendarListView', { today, past: true });

    expect([coming.length, past.length]).toEqual([0, 1]);
  });

  it('moves the end time with the start time, so the length stays', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, endTime: '12:30' }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', time: '18:00', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ time: '18:00', endTime: '19:30' });
  });

  it('leaves the end time where it is when the change names it too', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, endTime: '12:30' }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', time: '18:00', endTime: '20:00', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ time: '18:00', endTime: '20:00' });
  });

  it('leaves the end time where it is when moving it would pass midnight', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, time: '20:00', endTime: '23:00' }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', time: '22:00', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ time: '22:00', endTime: '23:00' });
  });

  it('moves the end date with the date of an event over several days', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, date: '2027-01-30', endDate: '2027-01-31' }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', date: '2027-02-27', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ date: '2027-02-27', endDate: '2027-02-28' });
  });

  it('gives an event from a template the template’s length', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Fredagscafé', date: null, isTemplate: true, time: '15:00', endTime: '18:00', at: 1 }, admin);

    await runMutation(o, 'createEvent', { id: 'e1', title: 'Fredagscafé', date: '2026-12-04', template: 't1', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ time: '15:00', endTime: '18:00' });
  });

  it('lists a month’s events, the past too, for Kalender', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, date: '2026-11-01' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'e2', date: '2026-12-06' }, user);

    const rows = await o.view<Row[]>('calendarListView', { month: '2026-11' });

    expect(rows.map((e) => e.id)).toEqual(['e1']);
  });

  it('lists a week’s events for Vecka, one begun the week before and still going among them', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, id: 'before', date: '2026-11-29' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'camp', date: '2026-11-28', endDate: '2026-12-01' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'monday', date: '2026-11-30' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'sunday', date: '2026-12-06' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'after', date: '2026-12-07' }, user);

    const rows = await o.view<Row[]>('calendarListView', { week: '2026-11-30' });

    expect(rows.map((e) => e.id)).toEqual(['camp', 'monday', 'sunday']);
  });

  it('gives each event its members and its words, for the start page’s filters', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, place: 'Kyrksalen' }, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ person: 'u2', name: 'Lena Sjö' }, { text: 'Karl D' }] }, user);

    const [row] = await o.view<{ persons: string[]; search: string }[]>('calendarListView', { today });

    expect(row).toMatchObject({ persons: ['u2'], search: 'gudstjänst kyrksalen lena sjö karl d' });
  });

  it('lists every event, past and coming, for a search', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, date: '2026-11-01' }, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'e2', date: '2026-12-06' }, user);

    const rows = await o.view<Row[]>('calendarListView', { all: true });

    expect(rows.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('refuses an event without a date', async () => {
    const o = org();

    await expect(runMutation(o, 'createEvent', { ...sunday, date: null }, user)).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('counts the fields that still need someone', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ text: 'Johan Lind' }] }, user);
    await runMutation(o, 'addEventField', { id: 'f2', eventId: 'e1', name: 'Ljud' }, user);

    const [row] = await o.view<Row[]>('calendarListView', { today });

    expect(row).toMatchObject({ filled: [{ name: 'Predikan', text: 'Johan Lind' }], missing: 1 });
  });

  it('writes a field’s entries whole, a person and text side by side', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Förebedjare' }, user);

    await runMutation(o, 'updateEventField', { id: 'f1', entries: [{ person: 'u2', name: 'Lena Sjö' }, { text: 'Karl D' }] }, user);

    const page = await o.view<{ fields: { entries: unknown[] }[] }>('eventView', { id: 'e1' });
    expect(page.fields[0]!.entries).toEqual([{ person: 'u2', name: 'Lena Sjö' }, { text: 'Karl D' }]);
  });

  it('offers the field names most recently used first, however often the others were', async () => {
    const o = org();
    for (const [id, date] of [['e1', '2026-10-04'], ['e2', '2026-10-11'], ['e3', '2026-11-15']]) {
      await runMutation(o, 'createEvent', { ...sunday, id, date }, user);
      await runMutation(o, 'addEventField', { id: `${id}-f`, eventId: id, name: id === 'e3' ? 'Barnkör' : 'Bildtekniker' }, user);
    }

    const suggestions = await o.view<{ fieldNames: string[] }>('eventSuggestionsView', {});

    expect(suggestions.fieldNames).toEqual(['Barnkör', 'Bildtekniker']);
  });

  it('moves a field to another place among the event’s', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    for (const [id, name] of [['f1', 'A'], ['f2', 'B'], ['f3', 'C']]) await runMutation(o, 'addEventField', { id, eventId: 'e1', name }, user);

    await runMutation(o, 'moveEventField', { id: 'f3', to: 0 }, user);

    const page = await o.view<{ fields: { name: string }[] }>('eventView', { id: 'e1' });
    expect(page.fields.map((f) => f.name)).toEqual(['C', 'A', 'B']);
  });

  it('makes Tabell’s columns of the field names in the order they first come', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'e2', date: '2026-12-04', title: 'Fredagscafé' }, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan' }, user);
    await runMutation(o, 'addEventField', { id: 'f2', eventId: 'e2', name: 'Kaffe' }, user);
    await runMutation(o, 'addEventField', { id: 'f3', eventId: 'e2', name: 'Predikan' }, user);

    const table = await o.view<{ columns: string[]; rows: { cells: Record<string, unknown> }[] }>('calendarTableView', { today });

    expect([table.columns, Object.keys(table.rows[0]!.cells)]).toEqual([['Predikan', 'Kaffe'], ['Predikan']]);
  });

  it('puts Tabell’s columns in the order of the templates’ fields, the others after them as they first come', async () => {
    // Arrange: the first event has Ljud before Predikan, the template Predikan before Ljud; Kaffe is in no template,
    // and the template's Musik in no event.
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, time: '11:00', at: 1 }, admin);
    for (const [i, name] of ['Predikan', 'Musik', 'Ljud'].entries()) await runMutation(o, 'addEventField', { id: `tf${i}`, eventId: 't1', name }, admin);
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Kaffe' }, user);
    await runMutation(o, 'addEventField', { id: 'f2', eventId: 'e1', name: 'Ljud' }, user);
    await runMutation(o, 'addEventField', { id: 'f3', eventId: 'e1', name: 'Predikan' }, user);

    // Act
    const table = await o.view<{ columns: string[] }>('calendarTableView', { today });

    // Assert
    expect(table.columns).toEqual(['Predikan', 'Ljud', 'Kaffe']);
  });
});

/** An event template Gudstjänst (t1) at 11 naming the presentation template Söndag (pt1), whose one item is a heading. */
async function withServiceTemplates() {
  const o = org();
  await runMutation(o, 'createTemplate', { id: 'pt1', name: 'Söndag' }, admin);
  await runMutation(o, 'addHeaderToPresentation', { itemId: 'h1', presentationId: 'pt1', title: 'Lovsång' }, admin);
  await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, time: '11:00', at: 1 }, admin);
  await runMutation(o, 'setTemplatePresentation', { id: 't1', presentationId: 'pt1', at: 1 }, admin);
  return o;
}

describe('templates', () => {
  it('copies a template’s fields and details into a new event', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Uthyrning', date: null, isTemplate: true, time: '11:00', place: 'Kyrksalen', note: 'Nyckel hos vaktmästaren', visibility: 'shown', at: 1 }, admin);
    await runMutation(o, 'addEventField', { id: 'tf1', eventId: 't1', name: 'Ansvarig' }, admin);

    await runMutation(o, 'createEvent', { id: 'e1', title: 'Uthyrning', date: '2026-12-06', template: 't1', at: 2 }, user);

    const page = await o.view<{ time: string; place: string; note: string; visibility: string; fields: { id: string; name: string }[] }>('eventView', { id: 'e1' });
    expect(page).toMatchObject({ time: '11:00', place: 'Kyrksalen', note: 'Nyckel hos vaktmästaren', visibility: 'shown', fields: [{ id: 'e1~tf1', name: 'Ansvarig' }] });
  });

  it('tells a template’s page from an event’s, and one in the trash', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, at: 1 }, admin);
    await runMutation(o, 'createEvent', sunday, user);

    await runMutation(o, 'trashEvent', { id: 'e1', at: 2 }, user);

    const page = (id: string) => o.view<{ isTemplate: boolean; deletedAt: number | null }>('eventView', { id });
    expect([await page('t1'), await page('e1')]).toMatchObject([
      { isTemplate: true, deletedAt: null },
      { isTemplate: false, deletedAt: 2 },
    ]);
  });

  it('keeps the weekday an admin gives a template', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, at: 1 }, admin);

    await runMutation(o, 'updateEvent', { id: 't1', weekday: 0, at: 2 }, admin);

    expect(await o.view('eventTemplatesView', {})).toMatchObject([{ id: 't1', weekday: 0 }]);
  });

  it('gives an event made from a template with a weekday no weekday of its own', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, weekday: 0, at: 1 }, admin);

    await runMutation(o, 'createEvent', { id: 'e1', title: 'Gudstjänst', date: '2026-12-06', template: 't1', at: 2 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ weekday: null });
  });

  it('refuses a weekday on an event, which has its date', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);

    await expect(runMutation(o, 'updateEvent', { id: 'e1', weekday: 0, at: 2 }, user)).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('lets only an admin change a template', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, at: 1 }, admin);

    await expect(runMutation(o, 'addEventField', { id: 'tf1', eventId: 't1', name: 'Predikan' }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('keeps templates out of Lista', async () => {
    const o = org();

    await runMutation(o, 'createEvent', { id: 't1', title: 'Gudstjänst', date: null, isTemplate: true, at: 1 }, admin);

    expect(await o.view<Row[]>('calendarListView', { today })).toEqual([]);
  });

  it('gives an event from a template its presentation, from the template’s presentation template', async () => {
    const o = await withServiceTemplates();

    await runMutation(o, 'createEvent', { id: 'e1', title: 'Gudstjänst', date: '2026-12-06', template: 't1', presentationId: 'p1', at: 2 }, user);

    const p = o.db0.prepare('SELECT name, event_date, time FROM presentations WHERE id = ?').get('p1');
    const items = o.db0.prepare('SELECT id, title FROM presentation_items WHERE presentation_id = ?').all('p1');
    expect([p, items, (await o.view<{ presentation: { id: string } }>('eventView', { id: 'e1' })).presentation.id]).toEqual([
      { name: 'Gudstjänst', event_date: '2026-12-06', time: '11:00' },
      [{ id: 'p1~h1', title: 'Lovsång' }],
      'p1',
    ]);
  });

  it('makes an event without a presentation when its template’s presentation template is in the trash', async () => {
    const o = await withServiceTemplates();
    await runMutation(o, 'trashTemplate', { id: 'pt1', at: 2 }, admin);

    await runMutation(o, 'createEvent', { id: 'e1', title: 'Gudstjänst', date: '2026-12-06', template: 't1', presentationId: 'p1', at: 3 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ presentation: null });
  });

  it('lets an event template name only a presentation template', async () => {
    const o = await withServiceTemplates();
    await runMutation(o, 'createPresentation', { id: 'p9', name: 'Konsert' }, user);

    await expect(runMutation(o, 'setTemplatePresentation', { id: 't1', presentationId: 'p9', at: 2 }, admin)).rejects.toMatchObject({ code: 'presentation-missing' });
  });

  it('makes an event without a template hidden outside the church', async () => {
    const o = org();

    await runMutation(o, 'createEvent', sunday, user);

    expect(await o.view<{ visibility: string }>('eventView', { id: 'e1' })).toMatchObject({ visibility: 'hidden' });
  });

  it('refuses an event shown as busy, which is no longer offered', async () => {
    const o = org();

    const made = runMutation(o, 'createEvent', { ...sunday, visibility: 'busy' }, user);

    await expect(made).rejects.toMatchObject({ code: 'invalid-args' });
  });
});

describe('the note', () => {
  it('keeps what is written in an event’s note, and clears it when emptied', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'updateEvent', { id: 'e1', note: '  Familjen Berg hyr  ', at: 2 }, user);
    const written = (await o.view<{ note: string | null }>('eventView', { id: 'e1' })).note;

    await runMutation(o, 'updateEvent', { id: 'e1', note: '', at: 3 }, user);

    expect([written, (await o.view<{ note: string | null }>('eventView', { id: 'e1' })).note]).toEqual(['Familjen Berg hyr', null]);
  });

  it('finds an event by its note in the search', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { ...sunday, note: 'Familjen Berg hyr' }, user);

    const [row] = await o.view<(Row & { search: string })[]>('calendarListView', { today });

    expect(row?.search).toContain('familjen berg');
  });

  it('hides an event shown as busy at the upgrade, its word with it, and keeps one shown', () => {
    const o = org();
    o.db0.exec(`INSERT INTO events (id, title, date, visibility, busy_word, is_template) VALUES
      ('e1', 'Bröllop', '2026-12-05', 'busy', 'Uthyrd', 0), ('e2', 'Konsert', '2026-12-06', 'shown', NULL, 0)`);

    // The column is there already in a database made new; the rest of the step is what is tried here.
    for (const sql of orgMigrations[32]!.slice(1)) o.db0.exec(sql);

    expect(o.db0.prepare('SELECT id, visibility, busy_word FROM events ORDER BY id').all()).toEqual([
      { id: 'e1', visibility: 'hidden', busy_word: null },
      { id: 'e2', visibility: 'shown', busy_word: null },
    ]);
  });
});

describe('the link to a presentation', () => {
  it('makes a presentation for an event with its title and date, linked', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);

    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    const p = o.db0.prepare('SELECT name, event_date, time FROM presentations WHERE id = ?').get('p1');
    expect([p, (await o.view<Row[]>('calendarListView', { today }))[0]!.presentation]).toEqual([
      { name: 'Gudstjänst', event_date: '2026-11-29', time: '11:00' },
      { id: 'p1', name: 'Gudstjänst' },
    ]);
  });

  it('makes an event’s presentation from the presentation template named', async () => {
    const o = await withServiceTemplates();
    await runMutation(o, 'createEvent', sunday, user);

    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', template: 'pt1', at: 2 }, user);

    expect(o.db0.prepare('SELECT title FROM presentation_items WHERE presentation_id = ?').all('p1')).toEqual([{ title: 'Lovsång' }]);
  });

  it('makes a new presentation for an event whose presentation is in the trash', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);
    await runMutation(o, 'trashPresentation', { id: 'p1', at: 3 }, user);

    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p2', name: 'Gudstjänst', at: 4 }, user);

    expect((await o.view<Row[]>('calendarListView', { today }))[0]!.presentation).toEqual({ id: 'p2', name: 'Gudstjänst' });
  });

  it('moves the linked presentation’s date with the event’s', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', date: '2026-12-06', place: 'Lillsalen', at: 3 }, user);

    expect(o.db0.prepare('SELECT event_date, location FROM presentations WHERE id = ?').get('p1')).toEqual({ event_date: '2026-12-06', location: 'Lillsalen' });
  });

  it('puts a presentation in the calendar again when its event is in the trash', async () => {
    const o = org();
    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Konsert', eventDate: '2026-12-12', time: '18:00' }, user);
    await runMutation(o, 'trashEvent', { id: 'p1', at: 2 }, user);

    await runMutation(o, 'createEventFromPresentation', { presentationId: 'p1', eventId: 'e1', at: 3 }, user);

    expect(await o.view('presentationEventView', { presentationId: 'p1' })).toMatchObject({ id: 'e1', title: 'Konsert', date: '2026-12-12', time: '18:00' });
  });

  it('names the linked presentation by the event’s title and gives it the event’s description', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', title: 'Adventsgudstjänst', description: 'Med nattvard', at: 3 }, user);

    expect(o.db0.prepare('SELECT name, description FROM presentations WHERE id = ?').get('p1')).toEqual({ name: 'Adventsgudstjänst', description: 'Med nattvard' });
  });

  it('keeps the presentation’s name when the event’s title is blanked', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'updateEvent', { id: 'e1', title: '', at: 3 }, user);

    expect(o.db0.prepare('SELECT name FROM presentations WHERE id = ?').get('p1')).toEqual({ name: 'Gudstjänst' });
  });

  it('gives the event the presentation’s new name as its title', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'renamePresentation', { id: 'p1', name: 'Julotta' }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ title: 'Julotta' });
  });

  it('makes a presentation’s event with its description', async () => {
    const o = org();

    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Konsert', eventDate: '2026-12-12', description: 'Kören sjunger' }, user);

    expect(await o.view('eventView', { id: 'p1' })).toMatchObject({ title: 'Konsert', description: 'Kören sjunger' });
  });

  it('takes a presentation from the event it was linked to when another links it', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'e2', date: '2026-12-06' }, user);
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'linkEventPresentation', { eventId: 'e2', presentationId: 'p1', at: 3 }, user);

    expect(o.db0.prepare('SELECT id FROM events WHERE presentation_id = ?').all('p1')).toEqual([{ id: 'e2' }]);
  });
});

describe('the trash', () => {
  it('lists a trashed event in the trash and not in Lista', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);

    await runMutation(o, 'trashEvent', { id: 'e1', at: 5 }, user);

    const trash = await o.view<{ kind: string }[]>('trashEntriesView', {});
    expect([trash.map((t) => t.kind), await o.view('calendarListView', { today })]).toEqual([['Event'], []]);
  });

  it('deletes an event and its fields for good from the trash', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan' }, user);
    await runMutation(o, 'trashEvent', { id: 'e1', at: 5 }, user);

    await runMutation(o, 'emptyTrash', {}, user);

    expect(o.db0.prepare('SELECT (SELECT count(*) FROM events) AS e, (SELECT count(*) FROM event_fields) AS f').get()).toEqual({ e: 0, f: 0 });
  });

  it('deletes an event template for good when an Admin empties the trash', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Söndag', date: null, isTemplate: true, at: 1 }, admin);
    await runMutation(o, 'trashEvent', { id: 't1', at: 5 }, admin);

    await runMutation(o, 'emptyTrash', {}, admin);

    expect(o.db0.prepare('SELECT count(*) AS n FROM events').get()).toEqual({ n: 0 });
  });

  it('keeps an event template in the trash when a member empties it', async () => {
    const o = org();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Söndag', date: null, isTemplate: true, at: 1 }, admin);
    await runMutation(o, 'trashEvent', { id: 't1', at: 5 }, admin);

    await runMutation(o, 'emptyTrash', {}, user);

    expect(o.db0.prepare('SELECT count(*) AS n FROM events').get()).toEqual({ n: 1 });
  });
});

describe('a person', () => {
  it('lists the coming events a member is in, with the fields', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Predikan', entries: [{ person: 'u2', name: 'Lena Sjö' }] }, user);
    await runMutation(o, 'addEventField', { id: 'f2', eventId: 'e1', name: 'Musik', entries: [{ text: 'Lena Sjö' }] }, user);

    const events = await o.view<{ id: string; fields: string[] }[]>('personEventsView', { person: 'u2', today });

    expect(events.map((e) => [e.id, e.fields])).toEqual([['e1', ['Predikan']]]);
  });
});

describe('suggestions', () => {
  it('offers the texts written before in fields of the same name, most used first', async () => {
    const o = org();
    await runMutation(o, 'createEvent', sunday, user);
    await runMutation(o, 'createEvent', { ...sunday, id: 'e2', date: '2026-12-06' }, user);
    await runMutation(o, 'addEventField', { id: 'f1', eventId: 'e1', name: 'Ljud', entries: [{ text: 'Olof V' }] }, user);
    await runMutation(o, 'addEventField', { id: 'f2', eventId: 'e2', name: 'Ljud', entries: [{ text: 'Tomas F' }, { text: 'Olof V' }] }, user);

    const s = await o.view<{ texts: Record<string, string[]> }>('eventSuggestionsView', {});

    expect(s.texts.Ljud).toEqual(['Olof V', 'Tomas F']);
  });
});

describe('the import', () => {
  it('writes imported events and their fields', async () => {
    const o = org();
    const event = { id: 'e1', title: 'Gudstjänst', date: '2026-11-29', time: '11:00', endDate: null, endTime: null, description: null, fields: [{ name: 'Predikan', entries: [{ text: 'Johan Lind' }] }] };

    await runMutation(o, 'importEvents', { events: [event], at: 1 }, user);

    const page = await o.view<{ fields: { id: string; name: string }[] }>('eventView', { id: 'e1' });
    expect(page.fields).toMatchObject([{ id: 'e1~0', name: 'Predikan' }]);
  });
});

describe('a presentation’s event', () => {
  const linked = (o: MutationDb & { db0: DatabaseSync }, presentationId: string) => o.db0.prepare('SELECT id, title, date, time, place FROM events WHERE presentation_id = ? AND deleted_at IS NULL').all(presentationId);

  it('makes the event of a presentation made with a date', async () => {
    const o = org();

    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Gudstjänst', eventDate: '2026-11-29', time: '11:00', location: 'Kyrksalen' }, user);

    expect(linked(o, 'p1')).toEqual([{ id: 'p1', title: 'Gudstjänst', date: '2026-11-29', time: '11:00', place: 'Kyrksalen' }]);
  });

  it('makes no event for a presentation without a date', async () => {
    const o = org();

    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Välkomstbild' }, user);

    expect(linked(o, 'p1')).toEqual([]);
  });

  it('writes a date changed in the presentation to its event', async () => {
    const o = org();
    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Gudstjänst', eventDate: '2026-11-29', time: '11:00' }, user);

    await runMutation(o, 'updatePresentation', { id: 'p1', eventDate: '2026-12-06', time: '18:00' }, user);

    expect(linked(o, 'p1')).toMatchObject([{ date: '2026-12-06', time: '18:00' }]);
  });

  it('makes the event when a presentation without a date gets one', async () => {
    const o = org();
    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Konsert' }, user);

    await runMutation(o, 'updatePresentation', { id: 'p1', eventDate: '2026-12-12' }, user);

    expect(linked(o, 'p1')).toMatchObject([{ title: 'Konsert', date: '2026-12-12' }]);
  });

  it('lets the event go, and keeps it, when the presentation’s date is taken away', async () => {
    const o = org();
    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Gudstjänst', eventDate: '2026-11-29' }, user);

    await runMutation(o, 'updatePresentation', { id: 'p1', eventDate: null }, user);

    expect([linked(o, 'p1'), o.db0.prepare('SELECT count(*) AS n FROM events').get()]).toEqual([[], { n: 1 }]);
  });

  it('makes the event of a presentation made from a template with a date', async () => {
    const o = org();
    await runMutation(o, 'createTemplate', { id: 't1', name: 'Söndag' }, admin);

    await runMutation(o, 'createFromTemplate', { id: 'p1', templateId: 't1', name: 'Söndag', eventDate: '2026-11-29', items: [], at: 1 }, user);

    expect(linked(o, 'p1')).toMatchObject([{ title: 'Söndag', date: '2026-11-29' }]);
  });

  it('gives the presentations with a date their events at the upgrade, and leaves the rest', () => {
    const o = org();
    o.db0.exec(`INSERT INTO presentations (id, name, event_date, time, location, is_template) VALUES
      ('p1', 'Gudstjänst', '2026-11-22', '11:00', 'Lundhagskyrkan', 0), ('p2', 'Utkast', NULL, NULL, NULL, 0), ('t1', 'Mall', NULL, '11:00', NULL, 1)`);

    for (const sql of orgMigrations[30]!) o.db0.exec(sql);

    expect(o.db0.prepare('SELECT id, title, date, time, place, presentation_id FROM events').all()).toEqual([
      { id: 'p1', title: 'Gudstjänst', date: '2026-11-22', time: '11:00', place: 'Lundhagskyrkan', presentation_id: 'p1' },
    ]);
  });
});

describe('rooms', () => {
  /** Kyrksalen (k) and Lillsalen (l), and Sunday's service at 11–12. */
  async function withRooms() {
    const o = org();
    await runMutation(o, 'createRoom', { id: 'k', name: 'Kyrksalen', at: 1 }, admin);
    await runMutation(o, 'createRoom', { id: 'l', name: 'Lillsalen', at: 1 }, admin);
    await runMutation(o, 'createEvent', { ...sunday, endTime: '12:00' }, user);
    return o;
  }

  it('shows an event’s rooms by name before its place as written', async () => {
    const o = await withRooms();
    await runMutation(o, 'updateEvent', { id: 'e1', place: 'och trädgården', at: 2 }, user);

    await runMutation(o, 'setEventRooms', { eventId: 'e1', roomIds: ['l', 'k'], at: 3 }, user);

    expect((await o.view<{ where: string }[]>('calendarListView', { today }))[0]!.where).toBe('Kyrksalen, Lillsalen, och trädgården');
  });

  it('gives the linked presentation the rooms in its place', async () => {
    const o = await withRooms();
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Gudstjänst', at: 2 }, user);

    await runMutation(o, 'setEventRooms', { eventId: 'e1', roomIds: ['k'], at: 3 }, user);

    expect(o.db0.prepare('SELECT location FROM presentations WHERE id = ?').get('p1')).toEqual({ location: 'Kyrksalen' });
  });

  it('lets only an admin make a room', async () => {
    const o = org();

    await expect(runMutation(o, 'createRoom', { id: 'k', name: 'Kyrksalen', at: 1 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('copies a template’s rooms into an event made from it', async () => {
    const o = await withRooms();
    await runMutation(o, 'createEvent', { id: 't1', title: 'Fika', date: null, isTemplate: true, at: 2 }, admin);
    await runMutation(o, 'setEventRooms', { eventId: 't1', roomIds: ['l'], at: 2 }, admin);

    await runMutation(o, 'createEvent', { id: 'e2', title: 'Fika', date: '2026-12-06', template: 't1', at: 3 }, user);

    expect(await o.view('eventView', { id: 'e2' })).toMatchObject({ rooms: [{ id: 'l', name: 'Lillsalen' }] });
  });

  it('names another event that takes the same room at the same time', async () => {
    const o = await withRooms();
    await runMutation(o, 'createEvent', { id: 'e2', title: 'Fika', date: sunday.date, time: '11:30', endTime: '13:00', at: 2 }, user);
    await runMutation(o, 'setEventRooms', { eventId: 'e1', roomIds: ['k', 'l'], at: 3 }, user);

    await runMutation(o, 'setEventRooms', { eventId: 'e2', roomIds: ['l'], at: 4 }, user);

    expect(await o.view('roomClashesView', { eventId: 'e1' })).toMatchObject([{ room: 'Lillsalen', eventId: 'e2', title: 'Fika' }]);
  });

  it('names no clash with an event in the same room at another time', async () => {
    const o = await withRooms();
    await runMutation(o, 'createEvent', { id: 'e2', title: 'Fika', date: sunday.date, time: '12:00', endTime: '13:00', at: 2 }, user);
    await runMutation(o, 'setEventRooms', { eventId: 'e1', roomIds: ['l'], at: 3 }, user);

    await runMutation(o, 'setEventRooms', { eventId: 'e2', roomIds: ['l'], at: 4 }, user);

    expect(await o.view('roomClashesView', { eventId: 'e1' })).toEqual([]);
  });

  it('lets the events go of a room deleted', async () => {
    const o = await withRooms();
    await runMutation(o, 'setEventRooms', { eventId: 'e1', roomIds: ['k'], at: 2 }, user);

    await runMutation(o, 'deleteRoom', { id: 'k', at: 3 }, admin);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ rooms: [], where: null });
  });
});

describe('a template’s next weekday', () => {
  it('is today while the template’s time is still to come', () => {
    expect(nextWeekday(0, '11:00', '2026-12-06T10:59')).toBe('2026-12-06');
  });

  it('is a week on once the template’s time has come', () => {
    expect(nextWeekday(0, '11:00', '2026-12-06T11:00')).toBe('2026-12-13');
  });

  it('is today all day for a template without a time', () => {
    expect(nextWeekday(0, null, '2026-12-06T23:30')).toBe('2026-12-06');
  });

  it('is the coming day of the week, past the end of a month', () => {
    expect(nextWeekday(4, null, '2026-12-30T12:00')).toBe('2026-12-31');
    expect(nextWeekday(0, null, '2026-12-30T12:00')).toBe('2027-01-03');
  });
});
