// When an event is (calendar.ts): its end moving with its start, and an end before the start, which the forms refuse.
import { describe, expect, it } from 'vitest';
import { endsBeforeStart, keepLength, type EventWhen } from '../src/calendar.ts';

const evening: EventWhen = { date: '2027-01-03', endDate: null, time: '18:00', endTime: '19:00' };

describe('endsBeforeStart', () => {
  it('is true for an end time before the start on the same day', () => {
    expect(endsBeforeStart({ ...evening, endTime: '17:59' })).toBe(true);
  });

  it('is true for the same day named as the end date too', () => {
    expect(endsBeforeStart({ ...evening, endDate: '2027-01-03', endTime: '01:00' })).toBe(true);
  });

  it('is false for an end after midnight, the day after', () => {
    expect(endsBeforeStart({ ...evening, endDate: '2027-01-04', endTime: '01:00' })).toBe(false);
  });

  it('is true for an end date before the first day, all day too', () => {
    expect(endsBeforeStart({ date: '2027-01-03', endDate: '2027-01-02', time: null, endTime: null })).toBe(true);
  });

  it('is false for an end at the start, and for none', () => {
    expect(endsBeforeStart({ ...evening, endTime: '18:00' })).toBe(false);
    expect(endsBeforeStart({ ...evening, endTime: null })).toBe(false);
  });

  it('is false for a template, which has no date: its end may be after midnight', () => {
    expect(endsBeforeStart({ date: null, endDate: null, time: '22:00', endTime: '01:00' })).toBe(false);
  });
});

describe('keepLength', () => {
  it('moves the end time as far as the start time', () => {
    expect(keepLength(evening, { time: '19:30' })).toEqual({ endTime: '20:30' });
  });

  it('leaves an end that would pass midnight where it is', () => {
    expect(keepLength(evening, { time: '23:30' })).toEqual({});
  });

  it('moves the end date as far as the date, past the end of a month', () => {
    expect(keepLength({ ...evening, endDate: '2027-01-04' }, { date: '2027-01-31' })).toEqual({ endDate: '2027-02-01' });
  });

  it('moves no end the change names itself', () => {
    expect(keepLength(evening, { time: '19:30', endTime: '21:00' })).toEqual({});
  });
});
