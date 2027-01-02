// What a change typed in an event's times makes of them (pages/calendar/when.ts).
import type { EventWhen } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { endsNextDay, madeWrong, typedWhen, whenBack, whenToWrite, whenWith } from '../src/pages/calendar/when.ts';

const when = (over: Partial<EventWhen> = {}): EventWhen => ({ date: '2030-05-04', endDate: null, time: '18:00', endTime: '22:00', ...over });

describe('typedWhen', () => {
  it('moves the end as far as the start', () => {
    expect(typedWhen(when(), { time: '17:00' })).toEqual({ time: '17:00', endTime: '21:00', endDate: null });
  });

  it('moves the end past midnight to the day after', () => {
    expect(typedWhen(when(), { time: '23:30' })).toEqual({ time: '23:30', endTime: '03:30', endDate: '2030-05-05' });
  });

  it('takes the day after that a first digit gave away again', () => {
    const from = when({ endTime: '20:00' });

    const typed = { ...typedWhen(from, { endTime: '02:00' }), ...typedWhen(from, { endTime: '22:00' }) };

    expect(typed).toEqual({ endTime: '22:00', endDate: null });
  });

  it('counts each digit from the times the field got focus with, and names an end that stays', () => {
    const from = when();

    const typed = { ...typedWhen(from, { time: '02:00' }), ...typedWhen(from, { time: '20:00' }) };

    expect(typed).toEqual({ time: '20:00', endTime: '00:00', endDate: '2030-05-05' });
  });

  it('moves the end date with the date', () => {
    expect(typedWhen(when({ endDate: '2030-05-05' }), { date: '2030-05-10' })).toEqual({ date: '2030-05-10', endDate: '2030-05-11' });
  });

  it('leaves an end time that is wrong already, so an earlier start puts it right', () => {
    expect(typedWhen(when({ endTime: '17:00' }), { time: '15:00' })).toEqual({ time: '15:00', endTime: '17:00', endDate: null });
  });

  it('leaves an end date that is wrong already, so an earlier date puts it right', () => {
    expect(typedWhen(when({ endDate: '2030-05-02' }), { date: '2030-05-01' })).toEqual({ date: '2030-05-01', endDate: '2030-05-02' });
  });
});

describe('whenToWrite', () => {
  const from = when();
  // Written after a pause at the first digit of 20:00, which the core made 02:00 to 06:00.
  const made = when({ time: '02:00', endTime: '06:00' });

  it('leaves the end to the core, so that one someone else has changed is kept', () => {
    const patch = whenToWrite({ time: '17:00' }, { from, made: null, stored: from });

    expect(patch).toEqual({ time: '17:00' });
    expect(whenWith(when({ endTime: '23:00' }), patch)).toEqual(when({ time: '17:00', endTime: '22:00' }));
  });

  it('names the end once a digit is written, counted from the times before it', () => {
    expect(whenToWrite({ time: '19:30' }, { from, made, stored: made })).toEqual({ time: '19:30', endTime: '23:30', endDate: null });
  });

  it('names it also while that write is on its way', () => {
    expect(whenToWrite({ time: '19:30' }, { from, made, stored: from })).toEqual({ time: '19:30', endTime: '23:30', endDate: null });
  });

  it('takes the day after a first digit gave the end away again', () => {
    const night = when({ endTime: '02:00', endDate: '2030-05-05' });

    expect(whenToWrite({ endTime: '20:00' }, { from, made: night, stored: night })).toEqual({ endTime: '20:00', endDate: null });
  });

  it('leaves an end someone else changed since the digit was written', () => {
    expect(whenToWrite({ time: '20:00' }, { from, made, stored: { ...made, endTime: '23:30' } })).toEqual({ time: '20:00' });
  });
});

describe('whenBack', () => {
  const before = when();
  const made = when({ time: '02:00', endTime: '06:00' });

  it('takes the start and the end it moved back', () => {
    expect(whenBack({ before, made }, made)).toEqual({ time: '18:00', endTime: '22:00' });
  });

  it('takes them back also while the write is on its way', () => {
    expect(whenBack({ before, made }, before)).toEqual({ time: '18:00', endTime: '22:00' });
  });

  it('names an end that did not move, so the core leaves it', () => {
    const late = when({ time: '20:00' });

    expect(whenBack({ before, made: late }, late)).toEqual({ time: '18:00', endTime: '22:00' });
  });

  it('takes the date and the end date back, an end date that was not there too', () => {
    expect(whenBack({ before, made: when({ date: '2030-05-01' }) }, when({ date: '2030-05-01' }))).toEqual({ date: '2030-05-04', endDate: null });
    expect(whenBack({ before, made: when({ endDate: '2030-05-10' }) }, when({ endDate: '2030-05-10' }))).toEqual({ endDate: null });
  });

  it('keeps an end someone else has changed since', () => {
    expect(whenBack({ before, made }, { ...made, endTime: '23:30' })).toEqual({ time: '18:00', endTime: '23:30' });
  });

  it('keeps a start and an end someone else has changed since', () => {
    expect(whenBack({ before, made }, when({ time: '09:00', endTime: '13:00' }))).toEqual({});
  });

  it('writes nothing where the start taken back would be after an end someone else has given', () => {
    expect(whenBack({ before, made }, { ...made, endTime: '08:00' })).toEqual({});
  });

  it('takes an event stored as 22:00 to 01:00 on one day back to that', () => {
    const overnight = when({ time: '22:00', endTime: '01:00' });
    const early = when({ time: '00:00', endTime: '01:00' });

    expect(whenBack({ before: overnight, made: early }, early)).toEqual({ time: '22:00', endTime: '01:00', endDate: null });
  });

  it('takes the day after that it gave the end back with it', () => {
    const night = when({ endTime: '01:00', endDate: '2030-05-05' });

    expect(whenBack({ before, made: night }, night)).toEqual({ endTime: '22:00', endDate: null });
  });

  it('keeps the day after of an end someone else has changed since', () => {
    const night = when({ time: '23:00', endTime: '03:00', endDate: '2030-05-05' });

    expect(whenBack({ before, made: night }, { ...night, endTime: '04:00' })).toEqual({ time: '18:00', endTime: '04:00' });
  });

  it('has nothing to take back once it is done', () => {
    expect(whenBack({ before, made: before }, { ...before, endTime: '23:30' })).toEqual({});
  });
});

describe('endsNextDay', () => {
  it('is true for an end after midnight the day after', () => {
    expect(endsNextDay(when({ endTime: '01:00', endDate: '2030-05-05' }))).toBe(true);
  });

  it("is true for a template's end before its start", () => {
    expect(endsNextDay(when({ date: null, endTime: '01:00' }))).toBe(true);
  });

  it('is false on the same day, and for an event over more days', () => {
    const others = [when(), when({ endTime: '01:00' }), when({ endTime: '01:00', endDate: '2030-05-06' }), when({ endDate: '2030-05-05' })];

    expect(others.map(endsNextDay)).toEqual([false, false, false, false]);
  });
});

describe('madeWrong', () => {
  const overnight = when({ time: '22:00', endTime: '01:00' });

  it('lets an event stored as 22:00 to 01:00 on one day move to another day', () => {
    expect(madeWrong(overnight, { ...overnight, date: '2030-05-11' })).toBe(false);
  });

  it('lets an event stored with its end days before its start move to another day, its end with it', () => {
    const stored = when({ endDate: '2030-05-02' });

    expect(madeWrong(stored, whenWith(stored, { date: '2030-05-11' }))).toBe(false);
  });

  it('finds a new time wrong in it', () => {
    expect(madeWrong(overnight, { ...overnight, time: '21:00' })).toBe(true);
  });

  it('finds an end typed before the start wrong', () => {
    expect(madeWrong(when(), when({ endTime: '17:00' }))).toBe(true);
  });

  it('finds an end date chosen before the date wrong', () => {
    expect(madeWrong(when(), when({ endDate: '2030-05-03' }))).toBe(true);
  });
});
