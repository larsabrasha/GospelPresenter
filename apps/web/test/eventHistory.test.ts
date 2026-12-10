import { describe, expect, it } from 'vitest';
import type { EventSnapshot } from '@gp/core';
import { changesBetween, historyEntries } from '../src/pages/calendar/eventHistory.ts';
import type { Version } from '../src/pages/versionHistory.ts';

const base: EventSnapshot = {
  title: 'Gudstjänst',
  date: '2026-12-13',
  time: '11:00',
  endDate: null,
  endTime: null,
  place: null,
  rooms: [],
  description: null,
  note: null,
  visibility: 'hidden',
  calendarId: 'calendar',
  renter: null,
  renterContact: null,
  fields: [{ id: 'F1', name: 'Predikan', entries: [{ text: 'Kalle' }] }],
};
const calendarName = (id: string | null) => (id === 'calendar' ? 'Kalender' : 'Ungdom');
const version = (id: string, userId: string, createdAt: number, s: EventSnapshot): Version => ({ id, userId, createdAt, data: JSON.stringify(s) });

describe('what changed between two versions of an event', () => {
  it('names a field whose names changed, before and after', () => {
    const after = { ...base, fields: [{ id: 'F1', name: 'Predikan', entries: [{ text: 'Lisa' }] }] };

    expect(changesBetween(base, after, calendarName, false)).toEqual([{ label: 'Predikan', before: 'Kalle', after: 'Lisa' }]);
  });

  it('says a field was removed', () => {
    expect(changesBetween(base, { ...base, fields: [] }, calendarName, false)).toEqual([{ label: 'Predikan', before: 'Kalle', after: 'borttagen' }]);
  });

  it('says an empty field was added', () => {
    const after = { ...base, fields: [...base.fields, { id: 'F2', name: 'Musik', entries: [] }] };

    expect(changesBetween(base, after, calendarName, false)).toEqual([{ label: 'Musik', before: '', after: 'tillagd' }]);
  });

  it('gives the place as its rooms by name and the place as written', () => {
    const after = { ...base, rooms: [{ id: 'R', name: 'Kyrksalen' }], place: 'Entrén' };

    expect(changesBetween(base, after, calendarName, false)).toEqual([{ label: 'Plats', before: '', after: 'Kyrksalen, Entrén' }]);
  });

  it('names the calendar by its name', () => {
    expect(changesBetween(base, { ...base, calendarId: 'youth' }, calendarName, false)).toEqual([{ label: 'Kalender', before: 'Kalender', after: 'Ungdom' }]);
  });

  it('leaves the renter out while the church has rentals off', () => {
    expect(changesBetween(base, { ...base, renter: 'Familjen Berg' }, calendarName, false)).toEqual([]);
  });

  it('says the order changed when only the fields moved', () => {
    const two = { ...base, fields: [...base.fields, { id: 'F2', name: 'Musik', entries: [] }] };
    const moved = { ...two, fields: two.fields.toReversed() };

    expect(changesBetween(two, moved, calendarName, false)).toEqual([{ label: 'Ordning', before: 'Predikan · Musik', after: 'Musik · Predikan' }]);
  });
});

describe('the history of an event', () => {
  it('is empty while no version is kept', () => {
    expect(historyEntries(base, [], calendarName, false)).toEqual([]);
  });

  it('names who made each state, from the version kept before their change, the oldest by no one', () => {
    const v1 = { ...base, title: 'Ett' };
    const v2 = { ...base, title: 'Två' };
    // Newest first: Bertil changed v1 into the event as it is now, Anna the oldest, v2, into v1.
    const versions = [version('E@2', 'bertil', 2000, v1), version('E@1', 'anna', 1000, v2)];

    const entries = historyEntries(base, versions, calendarName, false);

    expect(entries.map((e) => [e.versionId, e.userId, e.at, e.changes.map((c) => `${c.before}→${c.after}`)])).toEqual([
      [null, 'bertil', 2000, ['Ett→Gudstjänst']],
      ['E@2', 'anna', 1000, ['Två→Ett']],
      ['E@1', null, 1000, []],
    ]);
  });
});
