import { describe, expect, it } from 'vitest';
import { scheduleLine } from '../src/pages/templates.ts';

describe("an event template's weekday and time", () => {
  it('joins the day and the time', () => {
    expect(scheduleLine({ weekday: 0, time: '11:00' })).toBe('Söndag 11:00');
  });

  it('is null when the template has neither', () => {
    expect(scheduleLine({ weekday: null, time: null })).toBeNull();
  });
});
