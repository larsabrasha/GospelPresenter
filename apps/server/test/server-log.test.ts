// The log's cap (server-log.ts), on a clock the test moves.
import { describe, expect, it } from 'vitest';
import { cappedLog } from '../src/server-log.ts';

function setup() {
  const clock = { now: 1_000_000 };
  const lines: Record<string, unknown>[] = [];
  const log = cappedLog((e) => lines.push(e), () => clock.now);
  const times = (n: number, event: Record<string, unknown>) => {
    for (let i = 0; i < n; i++) log(event);
  };
  return { clock, lines, log, times };
}

const failed = { event: 'server-error', orgId: 'org-1', code: 'other' };
const WINDOW = 10 * 60_000;

describe('the capped log', () => {
  it('writes ten lines of the same and no eleventh', () => {
    const { lines, times } = setup();

    times(11, failed);

    expect(lines).toEqual(Array.from({ length: 10 }, () => failed));
  });

  it('says how many it left out, after the first line of the next window', () => {
    const { clock, lines, times, log } = setup();
    times(15, failed);
    clock.now += WINDOW;

    log(failed);

    expect(lines.slice(10)).toEqual([failed, { event: 'log-capped', of: 'server-error', code: 'other', orgId: 'org-1', dropped: 5 }]);
  });

  it('says nothing of a window that left nothing out', () => {
    const { clock, lines, times, log } = setup();
    times(10, failed);
    clock.now += WINDOW;

    log(failed);

    expect(lines).toHaveLength(11);
  });

  it.each([
    ['event', { ...failed, event: 'mail-failed' }],
    ['code', { ...failed, code: 'network' }],
    ['organisation', { ...failed, orgId: 'org-2' }],
  ])('counts another %s apart', (_, other) => {
    const { lines, times, log } = setup();
    times(11, failed);

    log(other);

    expect(lines.at(-1)).toEqual(other);
  });

  it('counts the kinds past two hundred together, so a flood of kinds is a few lines too', () => {
    const { lines, log } = setup();

    for (let i = 0; i < 1000; i++) log({ ...failed, orgId: `org-${i}` });

    expect(lines).toHaveLength(210);
  });

  it('makes room for new kinds once the windows before them are over, and tells what those left out', () => {
    const { clock, lines, times, log } = setup();
    times(12, failed);
    for (let i = 0; i < 199; i++) log({ ...failed, orgId: `old-${i}` });
    clock.now += WINDOW;
    const next = { ...failed, orgId: 'new' };

    log(next);

    expect(lines.slice(-2)).toEqual([{ event: 'log-capped', of: 'server-error', code: 'other', orgId: 'org-1', dropped: 2 }, next]);
  });

  it('never throws, so whoever logs goes on', () => {
    const log = cappedLog(() => {
      throw new Error('the disk is full');
    });

    expect(() => log(failed)).not.toThrow();
  });
});
