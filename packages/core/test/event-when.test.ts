// When an event is (calendar.ts): its end moving with its start, and an end before the start, which the forms refuse.
import { describe, expect, it } from 'vitest';
import { endDateFrom, endsBeforeStart, keepLength, type EventWhen } from '../src/calendar.ts';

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

describe('endDateFrom', () => {
  it('is the day after for an end after midnight, into the next year too', () => {
    expect(endDateFrom('2026-12-31', '23:30', '00:30')).toBe('2027-01-01');
  });

  it('is the day after for an end at midnight', () => {
    expect(endDateFrom('2027-01-03', '22:00', '00:00')).toBe('2027-01-04');
  });

  it('is none for an end almost a day later, which is a slip', () => {
    expect(endDateFrom('2027-01-03', '11:00', '10:00')).toBeNull();
  });

  it('is none for 9 typed for 21, which makes any event 12 hours too long', () => {
    expect(endDateFrom('2027-01-03', '19:00', '09:00')).toBeNull();
  });

  it("is the day after for a template's night of any length", () => {
    expect(endDateFrom('2027-01-03', '18:00', '09:00', true)).toBe('2027-01-04');
  });

  it('is none for an end after the start, and without times', () => {
    expect([endDateFrom('2027-01-03', '18:00', '19:00'), endDateFrom('2027-01-03', null, null)]).toEqual([null, null]);
  });
});

describe('keepLength', () => {
  it('moves the end time as far as the start time', () => {
    expect(keepLength(evening, { time: '19:30' })).toEqual({ endTime: '20:30' });
  });

  it('moves an end past midnight to the day after', () => {
    expect(keepLength(evening, { time: '23:30' })).toEqual({ endTime: '00:30', endDate: '2027-01-04' });
  });

  it('moves it back to the same day, the end date gone', () => {
    const night = { ...evening, time: '23:30', endDate: '2027-01-04', endTime: '00:30' };

    expect(keepLength(night, { time: '18:00' })).toEqual({ endTime: '19:00', endDate: null });
  });

  it('keeps a moved night to its days when the change moves the date too', () => {
    expect(keepLength(evening, { date: '2027-01-31', time: '23:30' })).toEqual({ endTime: '00:30', endDate: '2027-02-01' });
  });

  it('leaves the end of an event longer than 12 hours where it would pass midnight', () => {
    expect(keepLength({ ...evening, time: '09:00', endTime: '22:00' }, { time: '12:00' })).toEqual({});
  });

  it("moves a template's end past midnight, with no end date to give", () => {
    expect(keepLength({ ...evening, date: null }, { time: '23:30' })).toEqual({ endTime: '00:30' });
  });

  it('gives an end time before the start the day after, 12 hours on at most', () => {
    expect(keepLength(evening, { endTime: '06:00' })).toEqual({ endDate: '2027-01-04' });
    expect(keepLength(evening, { endTime: '06:01' })).toEqual({});
  });

  it('leaves the end date of an event over more days when its end time changes', () => {
    expect(keepLength({ ...evening, endDate: '2027-01-05' }, { endTime: '20:00' })).toEqual({});
  });

  it('leaves an end date the change names itself', () => {
    expect(keepLength(evening, { endTime: '01:00', endDate: '2027-01-03' })).toEqual({});
  });

  it('moves the end date as far as the date, past the end of a month', () => {
    expect(keepLength({ ...evening, endDate: '2027-01-04' }, { date: '2027-01-31' })).toEqual({ endDate: '2027-02-01' });
  });

  it('moves no end the change names itself', () => {
    expect(keepLength(evening, { time: '19:30', endTime: '21:00' })).toEqual({});
  });
});
