// The log's cap (server-log.ts), on a clock the test moves.
import { describe, expect, it } from 'vitest';
import { cappedLog, loggedId } from '../src/server-log.ts';

function setup() {
  const clock = { now: 1_000_000 };
  const lines: Record<string, unknown>[] = [];
  const log = cappedLog((e) => lines.push(e), () => clock.now);
  const times = (n: number, event: Record<string, unknown>) => {
    for (let i = 0; i < n; i++) log(event);
  };
  return { clock, lines, log, times };
}

const failed = { event: 'server-error', orgId: 'org-1', path: '/api/sync/push', code: 'other', at: ['worker.js:1:2', 'worker.js:3:4'] };
/** What `log-capped` says the lines left out were of. */
const about = { of: 'server-error', orgId: 'org-1', path: '/api/sync/push', code: 'other', at: 'worker.js:1:2' };
const WINDOW = 10 * 60_000;

describe('the capped log', () => {
  it('writes ten lines of the same, then says at once that the rest are left out', () => {
    const { lines, times } = setup();

    times(15, failed);

    expect(lines).toEqual([...Array.from({ length: 10 }, () => failed), { event: 'log-capped', ...about }]);
  });

  it('says how many it left out, after the first line of the next window', () => {
    const { clock, lines, times, log } = setup();
    times(15, failed);
    clock.now += WINDOW;

    log(failed);

    expect(lines.slice(11)).toEqual([failed, { event: 'log-capped', ...about, dropped: 5 }]);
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
    ['address', { ...failed, path: '/api/sync/pull' }],
    ['place in the code', { ...failed, at: ['worker.js:9:9', 'worker.js:3:4'] }],
  ])('counts another %s apart', (_, other) => {
    const { lines, times, log } = setup();
    times(11, failed);

    log(other);

    expect(lines.at(-1)).toEqual(other);
  });

  it.each([
    ['page', { where: '/live/*' }],
    ['place in the code', { stack: 'index.js:9:9' }],
  ])('counts a device\'s report from another %s apart', (_, over) => {
    const { lines, times, log } = setup();
    const report = { event: 'client-error', orgId: 'org-1', message: 'TypeError: other', where: '/admin/songs', stack: 'index.js:1:2\nindex.js:3:4' };
    times(11, report);

    log({ ...report, ...over });

    expect(lines.at(-1)).toEqual({ ...report, ...over });
  });

  it('counts the kinds past twenty of an event and organisation together, so a flood of kinds is a few lines too', () => {
    const { lines, log } = setup();

    for (let i = 0; i < 1000; i++) log({ ...failed, code: `code-${i}` });

    expect(lines).toHaveLength(20 + 10 + 1);
    expect(lines.at(-1)).toEqual({ event: 'log-capped', of: 'server-error', orgId: 'org-1', rest: true });
  });

  it.each([
    ['another organisation\'s', { ...failed, orgId: 'org-2' }],
    ['its own of another event', { ...failed, event: 'migration-failed' }],
    ['one of no organisation', { event: 'hourly-failed', code: 'other' }],
  ])('writes %s lines however many kinds an organisation floods it with', (_, other) => {
    const { lines, log } = setup();
    for (let i = 0; i < 1000; i++) log({ ...failed, code: `code-${i}` });

    log(other);

    expect(lines.at(-1)).toEqual(other);
  });

  it('writes a line of no organisation however many kinds of another such event there were', () => {
    const { lines, log } = setup();
    for (let i = 0; i < 1000; i++) log({ event: 'google-refused', reason: `reason-${i}` });
    const other = { event: 'hourly-failed', code: 'other' };

    log(other);

    expect(lines.at(-1)).toEqual(other);
  });

  it('counts the organisations past a thousand together, so its memory has an end', () => {
    const { lines, log } = setup();

    for (let i = 0; i < 1500; i++) log({ ...failed, orgId: `org-${i}` });

    expect(lines).toHaveLength(1000 + 10 + 1);
  });

  it('makes room for new kinds once the windows before them are over, and tells what those left out', () => {
    const { clock, lines, times, log } = setup();
    times(12, failed);
    for (let i = 0; i < 19; i++) log({ ...failed, code: `old-${i}` });
    clock.now += WINDOW;
    const next = { ...failed, code: 'new' };

    log(next);

    expect(lines.slice(-2)).toEqual([{ event: 'log-capped', ...about, dropped: 2 }, next]);
  });

  it('makes room for new organisations once the windows before them are over', () => {
    const { clock, lines, times, log } = setup();
    for (let i = 0; i < 1500; i++) log({ ...failed, orgId: `org-${i}` });
    clock.now += WINDOW;
    const before = lines.length;

    times(10, { ...failed, orgId: 'new' });

    expect(lines.slice(before).filter((l) => l.orgId === 'new')).toHaveLength(10);
  });

  it('never throws, so whoever logs goes on', () => {
    const log = cappedLog(() => {
      throw new Error('the disk is full');
    });

    expect(() => log(failed)).not.toThrow();
  });
});

describe('an id a client chose, in the log', () => {
  it('is kept when it is a random one, as our own clients make', () => {
    const id = crypto.randomUUID();

    expect(loggedId(id)).toBe(id);
  });

  it.each(['Markus Markörsson', '0700000000', 'd2f1c3b4-0000-4000-8000-000000000001 markor'])('is other when it may say something: %s', (id) => {
    expect(loggedId(id)).toBe('other');
  });
});
