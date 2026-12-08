// A calendar file read as the church's events (docs/planning.md, "Import from a calendar"): times in UTC, in a zone and
// for a whole day, the repeats Google's calendars write (weekly on a day, every other week, a count, a last day), the
// dates left out and the times moved. The events are made up, written as Google writes them.
import { describe, expect, it } from 'vitest';
import { eventsFromIcs } from '@gp/core';

const today = '2026-12-08';
const zone = 'Europe/Stockholm';

/** A calendar file named `name` holding `events`, each a VEVENT's lines. */
const ics = (events: string[][], name = 'Kyrkan') =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const read = (events: string[][]) => eventsFromIcs(ics(events), { today, zone });
const when = (events: string[][]) => read(events).events.map((e) => [e.date, e.time, e.endDate, e.endTime]);

describe('an event of its own', () => {
  it("reads the calendar's name", () => {
    expect(eventsFromIcs(ics([], 'Barn och unga'), { today, zone }).name).toBe('Barn och unga');
  });

  it('gives a time in UTC as the church\'s clock shows it', () => {
    expect(when([['UID:a', 'DTSTART:20261213T100000Z', 'DTEND:20261213T113000Z', 'SUMMARY:Gudstjänst']])).toEqual([['2026-12-13', '11:00', null, '12:30']]);
  });

  it('gives a time in summer in UTC as the church\'s summer clock shows it', () => {
    expect(when([['UID:a', 'DTSTART:20270613T090000Z', 'DTEND:20270613T100000Z']])).toEqual([['2027-06-13', '11:00', null, '12:00']]);
  });

  it('takes a time written in a zone as that zone\'s clock', () => {
    expect(when([['UID:a', 'DTSTART;TZID=Europe/London:20261213T100000', 'DTEND;TZID=Europe/London:20261213T110000']])).toEqual([['2026-12-13', '11:00', null, '12:00']]);
  });

  it("gives a day's event no time, and its last day when it lasts several", () => {
    expect(when([['UID:a', 'DTSTART;VALUE=DATE:20261219', 'DTEND;VALUE=DATE:20261221']])).toEqual([['2026-12-19', null, '2026-12-20', null]]);
  });

  it('takes the title, the description and the place, their escapes undone', () => {
    const [e] = read([['UID:a', 'DTSTART:20261213T100000Z', 'SUMMARY:Konsert\\, jul', 'DESCRIPTION:Rad ett\\nRad två', 'LOCATION:Kyrksalen']]).events;

    expect([e!.title, e!.description, e!.place]).toEqual(['Konsert, jul', 'Rad ett\nRad två', 'Kyrksalen']);
  });

  it('joins a folded line', () => {
    const [e] = read([['UID:a', 'DTSTART:20261213T100000Z', 'SUMMARY:Advents', ' gudstjänst']]).events;

    expect(e!.title).toBe('Adventsgudstjänst');
  });

  it('leaves out an event that ended before today', () => {
    expect(when([['UID:a', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z']])).toEqual([]);
  });

  it('keeps an event of several days that is still going on today', () => {
    expect(when([['UID:a', 'DTSTART;VALUE=DATE:20261206', 'DTEND;VALUE=DATE:20261210']])).toEqual([['2026-12-06', null, '2026-12-09', null]]);
  });

  it('leaves out a cancelled event', () => {
    expect(when([['UID:a', 'DTSTART:20261213T100000Z', 'STATUS:CANCELLED']])).toEqual([]);
  });

  it('gives an event the same id at every import', () => {
    const e = [['UID:abc@google.com', 'DTSTART:20261213T100000Z']];

    expect(read(e).events[0]!.id).toBe(read(e).events[0]!.id);
  });
});

describe('a repeating event', () => {
  const weekly = (rule: string, ...more: string[]) => [
    'UID:r',
    'DTSTART;TZID=Europe/Stockholm:20261201T180000',
    'DTEND;TZID=Europe/Stockholm:20261201T193000',
    `RRULE:${rule}`,
    'SUMMARY:Tonår',
    ...more,
  ];

  it('gives each week from today to its last day', () => {
    expect(when([weekly('FREQ=WEEKLY;UNTIL=20261222T170000Z')]).map((w) => w[0])).toEqual(['2026-12-08', '2026-12-15', '2026-12-22']);
  });

  it('gives every other week', () => {
    expect(when([weekly('FREQ=WEEKLY;UNTIL=20270105T170000Z;INTERVAL=2')]).map((w) => w[0])).toEqual(['2026-12-15', '2026-12-29']);
  });

  it('counts its times from its first, the past ones too', () => {
    expect(when([weekly('FREQ=WEEKLY;COUNT=3')]).map((w) => w[0])).toEqual(['2026-12-08', '2026-12-15']);
  });

  it('gives the days a week names', () => {
    expect(when([weekly('FREQ=WEEKLY;WKST=MO;COUNT=4;BYDAY=TU,TH')]).map((w) => w[0])).toEqual(['2026-12-08', '2026-12-10']);
  });

  it('keeps its clock in the zone it was written in across summer time', () => {
    const e = ['UID:s', 'DTSTART;TZID=Europe/Stockholm:20270321T110000', 'RRULE:FREQ=WEEKLY;COUNT=2'];

    expect(when([e]).map((w) => [w[0], w[1]])).toEqual([['2027-03-21', '11:00'], ['2027-03-28', '11:00']]);
  });

  it('gives the second Sunday of each month', () => {
    const e = ['UID:m', 'DTSTART;TZID=Europe/Stockholm:20261213T110000', 'RRULE:FREQ=MONTHLY;COUNT=3;BYDAY=2SU'];

    expect(when([e]).map((w) => w[0])).toEqual(['2026-12-13', '2027-01-10', '2027-02-14']);
  });

  it('gives its times up to a year ahead when it has no end', () => {
    expect(when([weekly('FREQ=WEEKLY')]).at(-1)![0]).toBe('2027-12-07');
  });

  it('leaves out a date left out', () => {
    expect(when([weekly('FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Europe/Stockholm:20261215T180000')]).map((w) => w[0])).toEqual(['2026-12-08', '2026-12-22']);
  });

  it('gives a time moved where it was moved to', () => {
    const moved = ['UID:r', 'RECURRENCE-ID;TZID=Europe/Stockholm:20261215T180000', 'DTSTART;TZID=Europe/Stockholm:20261216T190000', 'DTEND;TZID=Europe/Stockholm:20261216T200000', 'SUMMARY:Tonår'];

    expect(when([weekly('FREQ=WEEKLY;COUNT=3'), moved])).toEqual([
      ['2026-12-08', '18:00', null, '19:30'],
      ['2026-12-16', '19:00', null, '20:00'],
    ]);
  });

  it('leaves out an event whose rule asks for what is not read, naming it', () => {
    expect(read([weekly('FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU')])).toMatchObject({ events: [], skipped: ['Tonår'] });
  });
});
