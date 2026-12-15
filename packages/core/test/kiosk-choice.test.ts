import { describe, expect, it } from 'vitest';
import { kioskChoice } from '../src/kiosk-choice.ts';

const TODAY = '2026-12-20';
const at = (id: string, eventDate: string | null, time: string | null = null) => ({ id, eventDate, time });

describe('kioskChoice (spec 04 §12)', () => {
  it("offers today's presentation nearest in time, even one already begun", () => {
    const planned = [at('morning', TODAY, '09:00'), at('service', TODAY, '11:00'), at('evening', TODAY, '18:00')];

    const { first } = kioskChoice(planned, [], TODAY, 11 * 60 + 20);

    expect(first?.id).toBe('service');
  });

  it("offers one without a time only when none of today's has one", () => {
    const planned = [at('untimed', TODAY), at('evening', TODAY, '18:00')];

    const { first } = kioskChoice(planned, [], TODAY, 9 * 60);

    expect(first?.id).toBe('evening');
  });

  it('offers none with no event today', () => {
    const planned = [at('tomorrow', '2026-12-21', '11:00')];

    const { first } = kioskChoice(planned, [at('loose', null)], TODAY, 9 * 60);

    expect(first).toBeNull();
  });

  it('lists every presentation, upcoming first, then those with no date', () => {
    const planned = [at('today', TODAY, '11:00'), at('tomorrow', '2026-12-21')];

    const { all } = kioskChoice(planned, [at('loose', null)], TODAY, 9 * 60);

    expect(all.map((p) => p.id)).toEqual(['today', 'tomorrow', 'loose']);
  });
});
