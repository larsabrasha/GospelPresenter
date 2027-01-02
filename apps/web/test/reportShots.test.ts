// A bug report's screenshots as the server answers with them, and the size each is sent in (docs/bug-reports.md). How they
// are drawn is in apps/desktop/e2e/bug-report-shots.spec.ts, as it takes a browser.
import { BUG_REPORT_LIMITS } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { chosenSizes, shotsOf, type Shot } from '../src/report/shots.ts';

describe("a bug report's screenshots", () => {
  it('are all of them, in their order', () => {
    expect(shotsOf({ shot: 'a', moreShots: ['b', 'c'] })).toEqual(['a', 'b', 'c']);
  });

  it('are the one that a server of before answers with', () => {
    expect(shotsOf({ shot: 'a' })).toEqual(['a']);
  });

  it('are none when none was sent', () => {
    expect(shotsOf({ shot: null, moreShots: [] })).toEqual([]);
  });
});

describe('the size a screenshot is shown and sent in', () => {
  const ALL = BUG_REPORT_LIMITS.shot;
  const shot = (id: string, large: number, small = Math.min(large, ALL / BUG_REPORT_LIMITS.shots)): Shot => ({ id, large: id.padEnd(large, 'L'), small: id.padEnd(small, 's') });

  it('is the large one while all fit together', () => {
    const shots = [shot('a', ALL / 2), shot('b', ALL / 2)];

    expect(chosenSizes(shots)).toEqual(shots.map((s) => s.large));
  });

  it('is the small one for the largest only, when that is enough', () => {
    const [a, b, c] = [shot('a', ALL * 0.3), shot('b', ALL * 0.6), shot('c', ALL * 0.3)];

    expect(chosenSizes([a, b, c])).toEqual([a.large, b.small, c.large]);
  });

  it('is large again once another is removed', () => {
    const [a, b] = [shot('a', ALL), shot('b', ALL)];
    expect(chosenSizes([a, b])).toEqual([a.small, b.small]);

    expect(chosenSizes([a])).toEqual([a.large]);
  });

  it('lets five of the largest fit', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => shot(id, ALL));

    expect(chosenSizes(five).join('')).toHaveLength(ALL);
  });
});
