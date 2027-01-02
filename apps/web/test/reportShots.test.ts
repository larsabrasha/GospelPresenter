// A bug report's screenshots as the server answers with them (docs/bug-reports.md). That five fit together, whatever they
// show, is in apps/desktop/e2e/bug-report-shots.spec.ts, as it takes a browser to draw them.
import { describe, expect, it } from 'vitest';
import { shotsOf } from '../src/report/shots.ts';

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
