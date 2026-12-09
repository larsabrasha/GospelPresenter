import { describe, expect, it } from 'vitest';
import { readStartUrl, startSearch, type StartUrl } from '../src/pages/startUrl.ts';

const plain: StartUrl = {
  view: 'list',
  query: '',
  date: null,
  flags: { calendar: false, presentation: false, mine: false, rentals: false, hiddenCalendars: [], hiddenRooms: [] },
};

describe("the start page's address", () => {
  it('names nothing when it holds none of the start page’s keys', () => {
    expect(readStartUrl('?other=1')).toBeNull();
  });

  it('names the view always, so a bare start page is told from the device’s', () => {
    expect(startSearch(plain)).toBe('?view=list');
  });

  it('reads back what it wrote: the view, the search, Datum’s day, the quick filters and the hidden calendars and rooms', () => {
    const state: StartUrl = {
      view: 'table',
      query: 'fika och bön',
      date: '2026-12-24',
      flags: { calendar: true, presentation: true, mine: true, rentals: false, hiddenCalendars: ['a', 'b'], hiddenRooms: ['r1', ''] },
    };

    expect(readStartUrl(startSearch(state))).toEqual(state);
  });

  it('writes Utan lokal as none among the rooms hidden', () => {
    expect(startSearch({ ...plain, flags: { ...plain.flags, hiddenRooms: [''] } })).toBe('?view=list&hide-rooms=none');
  });

  it('leaves Datum off for a date it cannot read, and takes Lista for a view it does not know', () => {
    expect(readStartUrl('?view=kanban&date=jul')).toEqual(plain);
  });
});
