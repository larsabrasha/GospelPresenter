import { describe, expect, it } from 'vitest';
import type { EventRow } from '../src/pages/calendar/data.ts';
import { byWeek, comingThenPast, dayOf, earlierTitle, earlierWeeks, mondayOf, morningOf, NO_ROOM, weekdayColour, weekDays, weekendTint, weekNumber, weekTitle } from '../src/pages/calendar/week.ts';

// Vecka's days and blocks (docs/planning.md, "Vecka"); the week's events are the core's `calendarListView` {week},
// tested in packages/core/test/node/calendar.test.ts.

const NONE = new Set<string>();

/** An event on Sunday 6 December, 11–12, in no room, changed by `over`. */
function event(over: Partial<EventRow>): EventRow {
  return {
    id: 'e', title: 'Gudstjänst', date: '2026-12-06', time: '11:00', endDate: null, endTime: '12:00', place: null, rooms: [],
    where: null, description: null, note: null, visibility: 'hidden', presentation: null, renter: null, renterContact: null, weekday: null, calendarId: 'calendar', ...over,
  };
}
const kyrksalen = { id: 'k', name: 'Kyrksalen' };
const lillsalen = { id: 'l', name: 'Lillsalen' };

describe('the week', () => {
  it('starts on the Monday, from any day of it', () => {
    expect([mondayOf('2026-11-30'), mondayOf('2026-12-03'), mondayOf('2026-12-06')]).toEqual(['2026-11-30', '2026-11-30', '2026-11-30']);
  });

  it('has seven days, across a month’s end', () => {
    expect(weekDays('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });

  it('numbers the weeks as Sweden does, week 1 the one with the year’s first Thursday', () => {
    expect([weekNumber('2026-11-30'), weekNumber('2026-12-28'), weekNumber('2027-01-04'), weekNumber('2020-12-28')]).toEqual([49, 53, 1, 53]);
  });
});

describe('a day of the week', () => {
  it('gives an event in two rooms one block, naming both', () => {
    const day = dayOf([event({ rooms: [kyrksalen, lillsalen] })], '2026-12-06', NONE);

    expect(day.blocks.map((b) => [b.room, b.rooms])).toEqual([['k', ['k', 'l']]]);
  });

  it('keeps an event in two rooms while one of them is shown, in the shown one’s colour', () => {
    const day = dayOf([event({ rooms: [kyrksalen, lillsalen] })], '2026-12-06', new Set(['k']));

    expect(day.blocks.map((b) => [b.room, b.rooms])).toEqual([['l', ['l']]]);
  });

  it('marks a clash where an event in two rooms overlaps another in one of them', () => {
    const day = dayOf([event({ id: 'a', rooms: [kyrksalen, lillsalen] }), event({ id: 'b', rooms: [lillsalen], time: '11:30' })], '2026-12-06', NONE);

    expect(day.blocks.map((b) => [b.event.id, b.clash])).toEqual([['a', true], ['b', true]]);
  });

  it('leaves a hidden room’s blocks out, and the events without a room under their own key', () => {
    const day = dayOf([event({ id: 'a', rooms: [kyrksalen] }), event({ id: 'b' })], '2026-12-06', new Set(['k']));

    expect(day.blocks.map((b) => [b.event.id, b.room])).toEqual([['b', NO_ROOM]]);
  });

  it('puts blocks that overlap side by side, and one after them across the whole width', () => {
    const day = dayOf([event({ id: 'a', rooms: [kyrksalen] }), event({ id: 'b', rooms: [lillsalen], time: '11:30' }), event({ id: 'c', time: '13:00', endTime: '14:00' })], '2026-12-06', NONE);

    expect(day.blocks.map((b) => [b.event.id, b.lane, b.lanes])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
  });

  it('marks a clash only where one room is taken twice at once', () => {
    const day = dayOf([event({ id: 'a', rooms: [kyrksalen] }), event({ id: 'b', rooms: [kyrksalen], time: '11:30' }), event({ id: 'c', rooms: [lillsalen] })], '2026-12-06', NONE);

    expect(day.blocks.map((b) => [b.event.id, b.clash])).toEqual([['a', true], ['c', false], ['b', true]]);
  });

  it('gives an event without an end an hour', () => {
    const [block] = dayOf([event({ endTime: null })], '2026-12-06', NONE).blocks;

    expect([block?.from, block?.to]).toEqual([11 * 60, 12 * 60]);
  });

  it('runs an event over the night to midnight, and on from midnight the day after', () => {
    const camp = event({ time: '18:00', endDate: '2026-12-07', endTime: '10:00' });

    const days = [dayOf([camp], '2026-12-06', NONE), dayOf([camp], '2026-12-07', NONE)];

    expect(days.map((d) => d.blocks.map((b) => [b.from, b.to]))).toEqual([[[18 * 60, 24 * 60]], [[0, 10 * 60]]]);
  });

  it('keeps an event without a time out of the hours, as all day', () => {
    const day = dayOf([event({ time: null, endTime: null })], '2026-12-06', NONE);

    expect([day.blocks.length, day.allDay.map((a) => a.event.id)]).toEqual([0, ['e']]);
  });

  it('opens the week at 07, or earlier when an event begins earlier', () => {
    const early = dayOf([event({ time: '06:30', endTime: '07:30' })], '2026-12-06', NONE);

    expect([morningOf([dayOf([event({})], '2026-12-06', NONE)]), morningOf([early])]).toEqual([7, 6]);
  });

  it('opens the week at 07 though an event goes on past midnight into it', () => {
    const night = event({ time: '20:00', endDate: '2026-12-07', endTime: '01:00' });

    expect(morningOf([dayOf([night], '2026-12-07', NONE)])).toBe(7);
  });

  it('leaves an event ending at 00:00 off the day it ends, as calendars do', () => {
    const evening = event({ time: '20:00', endDate: '2026-12-07', endTime: '00:00' });

    const days = [dayOf([evening], '2026-12-06', NONE), dayOf([evening], '2026-12-07', NONE)];

    expect(days.map((d) => d.blocks.map((b) => [b.from, b.to]))).toEqual([[[20 * 60, 24 * 60]], []]);
  });
});

describe("Lista's week headings", () => {
  it('names the week, its days and its month, the same from the left', () => {
    expect(weekTitle('2026-12-21', '2026-12-10')).toBe('Vecka 52 · 21–27 dec');
  });

  it('says (denna vecka) after this week', () => {
    expect(weekTitle('2026-12-07', '2026-12-10')).toBe('Vecka 50 · 7–13 dec (denna vecka)');
  });

  it('says (nästa vecka) after the next', () => {
    expect(weekTitle('2026-12-14', '2026-12-10')).toBe('Vecka 51 · 14–20 dec (nästa vecka)');
  });

  it('adds the year to a week of another year', () => {
    expect(weekTitle('2027-01-04', '2026-12-10')).toBe('Vecka 1 · 4–10 jan 2027');
  });
});

describe('rows by week, for Lista and Tabell', () => {
  it('puts a Saturday and the Sunday after it in one week, and the Monday after in the next', () => {
    // Arrange
    const rows = [{ date: '2026-12-19' }, { date: '2026-12-20' }, { date: '2026-12-21' }];

    // Act
    const weeks = byWeek(rows);

    // Assert
    expect(weeks.map((w) => [w.monday, w.rows.length])).toEqual([
      ['2026-12-14', 2],
      ['2026-12-21', 1],
    ]);
  });

  it('keeps the rows without a date as one group of their own', () => {
    // Arrange
    const rows = [{ date: '2026-12-20' }, { date: null }, { date: null }];

    // Act
    const weeks = byWeek(rows);

    // Assert
    expect(weeks.map((w) => [w.monday, w.rows.length])).toEqual([
      ['2026-12-14', 1],
      ['', 2],
    ]);
  });
});

describe('the weeks before today, for Visa tidigare', () => {
  /** What has been, latest first, as the core's view has it: an event a day, by its date. */
  const past = (...dates: string[]) => dates.map((date) => ({ date, time: '11:00' }));

  it('takes the four nearest weeks with something in them, past a gap, oldest first', () => {
    // Arrange: nothing between 20 December and 29 November.
    const rows = past('2027-01-12', '2027-01-06', '2026-12-31', '2026-12-20', '2026-11-29', '2026-11-22');

    // Act
    const { weeks, more } = earlierWeeks(rows, 4);

    // Assert
    expect([weeks.map((w) => w.monday), more]).toEqual([['2026-12-14', '2026-12-28', '2027-01-04', '2027-01-11'], true]);
  });

  it('gives those there are when fewer than asked for are left, and says so', () => {
    // Arrange
    const rows = past('2027-01-06', '2026-12-20');

    // Act
    const { weeks, more } = earlierWeeks(rows, 4);

    // Assert
    expect([weeks.map((w) => w.monday), more]).toEqual([['2026-12-14', '2027-01-04'], false]);
  });

  it('keeps week 53 whole over the turn of the year, before week 1', () => {
    // Arrange: a Thursday in December and the Sunday after it in January, one week; then the week after.
    const rows = past('2027-01-04', '2027-01-03', '2026-12-31');

    // Act
    const { weeks } = earlierWeeks(rows, 4);

    // Assert
    expect(weeks.map((w) => [weekNumber(w.monday), w.rows.map((r) => r.date)])).toEqual([
      [53, ['2026-12-31', '2027-01-03']],
      [1, ['2027-01-04']],
    ]);
  });

  it('has a week’s events in the order they came, one all day before the day’s others', () => {
    // Arrange: one Sunday, latest first.
    const rows = [
      { id: 'kväll', date: '2026-12-20', time: '18:00' },
      { id: 'dag a', date: '2026-12-20', time: '11:00' },
      { id: 'dag b', date: '2026-12-20', time: '11:00' },
      { id: 'heldag', date: '2026-12-20', time: null },
    ];

    // Act
    const { weeks } = earlierWeeks(rows, 4);

    // Assert
    expect(weeks[0]?.rows.map((r) => r.id)).toEqual(['heldag', 'dag a', 'dag b', 'kväll']);
  });

  it('calls this week’s days that have been Tidigare denna vecka, and an older week by its number', () => {
    // Act
    const titles = [earlierTitle('2027-01-11', '2027-01-13'), earlierTitle('2027-01-04', '2027-01-13')];

    // Assert
    expect(titles).toEqual(['Tidigare denna vecka', 'Vecka 1 · 4–10 jan']);
  });
});

describe('what a search finds, what is to come before what has been', () => {
  const TODAY = '2027-01-13';
  /** Events in the core's order, oldest first, by their dates. */
  const found = (...dates: (string | null)[]) => dates.map((date) => ({ date, endDate: null }));

  it('has what is to come from today on, then what has been, the latest first', () => {
    // Act
    const { rows, pastFrom } = comingThenPast(found('2026-12-20', '2027-01-12', '2027-01-13', '2027-01-17'), TODAY);

    // Assert
    expect([rows.map((r) => r.date), pastFrom]).toEqual([['2027-01-13', '2027-01-17', '2027-01-12', '2026-12-20'], 2]);
  });

  it('counts an event over several days as one to come until its last day is past', () => {
    // Arrange: one that ends today, one that ended yesterday.
    const going = { date: '2027-01-10', endDate: '2027-01-13' };
    const gone = { date: '2027-01-10', endDate: '2027-01-12' };

    // Act
    const { rows, pastFrom } = comingThenPast([gone, going], TODAY);

    // Assert
    expect([rows, pastFrom]).toEqual([[going, gone], 1]);
  });

  it('counts an event without a date as one to come', () => {
    // Act
    const { rows, pastFrom } = comingThenPast(found(null, '2026-12-20'), TODAY);

    // Assert
    expect([rows.map((r) => r.date), pastFrom]).toEqual([[null, '2026-12-20'], 1]);
  });
});

describe("a weekday's colour", () => {
  it('is red on a Sunday', () => {
    // Act
    const colour = weekdayColour('2026-12-13');

    // Assert
    expect(colour).toContain('text-red-600');
  });

  it('is grey on a Saturday', () => {
    // Act
    const colour = weekdayColour('2026-12-12');

    // Assert
    expect(colour).toContain('text-stone-500');
  });
});

describe("the weekend's tint in Vecka", () => {
  it('shades a Saturday', () => {
    // Act
    const tint = weekendTint('2026-12-12');

    // Assert
    expect(tint).not.toBe('');
  });

  it('leaves a Friday as it is', () => {
    // Act
    const tint = weekendTint('2026-12-11');

    // Assert
    expect(tint).toBe('');
  });
});
