// What a change typed in an event's times makes of them (pages/calendar/when.ts).
import type { EventWhen } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { madeWrong, typedWhen } from '../src/pages/calendar/when.ts';

const when = (over: Partial<EventWhen> = {}): EventWhen => ({ date: '2030-05-04', endDate: null, time: '18:00', endTime: '22:00', ...over });

describe('typedWhen', () => {
  it('moves the end as far as the start', () => {
    expect(typedWhen(when(), { time: '17:00' })).toEqual({ time: '17:00', endTime: '21:00' });
  });

  it('counts each digit from the times the field got focus with, and names an end that stays', () => {
    const from = when();

    const typed = { ...typedWhen(from, { time: '02:00' }), ...typedWhen(from, { time: '20:00' }) };

    expect(typed).toEqual({ time: '20:00', endTime: '22:00' });
  });

  it('moves the end date with the date', () => {
    expect(typedWhen(when({ endDate: '2030-05-05' }), { date: '2030-05-10' })).toEqual({ date: '2030-05-10', endDate: '2030-05-11' });
  });

  it('leaves an end time that is wrong already, so an earlier start puts it right', () => {
    expect(typedWhen(when({ endTime: '17:00' }), { time: '15:00' })).toEqual({ time: '15:00', endTime: '17:00' });
  });

  it('leaves an end date that is wrong already, so an earlier date puts it right', () => {
    expect(typedWhen(when({ endDate: '2030-05-02' }), { date: '2030-05-01' })).toEqual({ date: '2030-05-01', endDate: '2030-05-02' });
  });
});

describe('madeWrong', () => {
  const overnight = when({ time: '22:00', endTime: '01:00' });

  it('lets an event stored as 22:00 to 01:00 on one day move to another day', () => {
    expect(madeWrong(overnight, { ...overnight, date: '2030-05-11' })).toBe(false);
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
