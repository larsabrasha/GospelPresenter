// When a device tells that its sync stands still (sync-stall.ts), on samples a minute apart.
import { describe, expect, it } from 'vitest';
import { syncStall, type Stall, type StallReport, type SyncSample } from '../src/index.ts';

const MINUTE = 60_000;
const works: Omit<SyncSample, 'at'> = { connected: true, syncing: false, pending: 0, failedRuns: 0, updateRequired: false, signedOut: false };
const offline = { connected: false };

/** A device looked at from minute 0: `look` says how it is for so many minutes, `sleep` moves the clock without a look. */
function device(lastTold: number | null = null) {
  let stall: Stall | null = null;
  let minute = 0;
  let told = lastTold;
  const reports: (StallReport & { at: number })[] = [];
  const look = (how: Partial<SyncSample>, minutes = 1) => {
    for (let i = 0; i < minutes; i++, minute++) {
      const next = syncStall(stall, { ...works, ...how, at: minute * MINUTE }, told);
      stall = next.stall;
      if (!next.report) continue;
      reports.push({ ...next.report, at: minute });
      if (next.report.kind === 'sync-stalled') told = minute * MINUTE;
    }
  };
  const sleep = (minutes: number) => void (minute += minutes);
  return { look, sleep, reports };
}

describe('sync that stands still', () => {
  it.each([
    ['update-required', { updateRequired: true, connected: false }, 10],
    ['offline', offline, 10],
    ['failing', { failedRuns: 2 }, 10],
    ['waiting', { pending: 3 }, 10],
    ['busy', { syncing: true, pending: 3 }, 30],
  ] as const)('is told once its limit is reached, not the minute before: %s', (cause, how, limit) => {
    const d = device();

    d.look(how, limit); // minutes 0 to limit - 1
    const before = [...d.reports];
    d.look(how);

    expect([before, d.reports]).toEqual([[], [{ kind: 'sync-stalled', cause, minutes: limit, pending: 'pending' in how ? how.pending : 0, at: limit }]]);
  });

  it('is told once, however long it lasts', () => {
    const d = device();

    d.look(offline, 300);

    expect(d.reports).toHaveLength(1);
  });

  it('is told to be over, with how long it was and what waits', () => {
    const d = device();
    d.look(offline, 26);

    d.look({});

    expect(d.reports[1]).toEqual({ kind: 'sync-resumed', cause: 'offline', minutes: 25, pending: 0, at: 26 });
  });

  it('is not told to be over when it was too short to tell of', () => {
    const d = device();

    d.look(offline, 9);
    d.look({}, 5);

    expect(d.reports).toEqual([]);
  });

  it('begins anew after a moment that works', () => {
    const d = device();
    d.look(offline, 9);
    d.look({});

    d.look(offline, 9);

    expect(d.reports).toEqual([]);
  });

  it('does not count a night\'s sleep', () => {
    const d = device();
    d.look(offline, 5);
    d.sleep(8 * 60);

    d.look(offline, 6);
    const asleep = [...d.reports];
    d.look(offline);

    expect([asleep, d.reports.map((r) => r.minutes)]).toEqual([[], [10]]);
  });

  it('counts a look that came two minutes late', () => {
    const d = device();
    d.look(offline, 5);
    d.sleep(2);

    d.look(offline, 4);

    expect(d.reports).toMatchObject([{ at: 10 }]);
  });

  it('is told though the device goes between two causes', () => {
    const d = device();

    for (let i = 0; i < 12; i++) {
      d.look(offline);
      d.look({ failedRuns: 1 });
    }

    expect(d.reports).toHaveLength(1);
  });

  it('is not told for a long upload\'s last changes, which waited while it was sent', () => {
    const d = device();

    d.look({ syncing: true, pending: 500 }, 25);
    d.look({ pending: 2 }, 5);
    d.look({});

    expect(d.reports).toEqual([]);
  });

  it('is no fault signed out: nothing is told, and nothing is told to be over', () => {
    const d = device();
    d.look(offline, 15);

    d.look({ signedOut: true, connected: false }, 60);
    d.look({});

    expect(d.reports.map((r) => r.kind)).toEqual(['sync-stalled']);
  });

  it('is told once an hour at most: a second stop waits for the hour, and is told then if it stands', () => {
    const d = device();
    d.look(offline, 11);
    d.look({});

    d.look(offline, 70);

    expect(d.reports.map((r) => [r.kind, r.at])).toEqual([['sync-stalled', 10], ['sync-resumed', 11], ['sync-stalled', 70]]);
  });

  it('is told when the last time told is in the future, as after the clock was set back', () => {
    const d = device(1_000 * MINUTE);

    d.look(offline, 11);

    expect(d.reports).toHaveLength(1);
  });
});
