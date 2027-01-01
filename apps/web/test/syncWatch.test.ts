import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientErrorReport } from '@gp/core';
import type { DbStatus } from '../src/db/protocol.ts';
import { appCommit } from '../src/version.ts';

// The device's own watch on its sync (syncWatch.ts), under a clock the test moves; when to tell is the core's (sync-stall.test.ts).
const stored = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
});
vi.stubGlobal('location', { origin: 'http://kyrkan.local', pathname: '/presentations/P1' });
const got: ClientErrorReport[] = [];
vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
  got.push(JSON.parse(init.body) as ClientErrorReport);
  return new Response('{}');
});
const { saveSession } = await import('../src/auth/session.ts');
const { watchSync } = await import('../src/syncWatch.ts');

const synced: DbStatus = { storage: 'opfs', connected: true, unreachable: false, syncing: false, failedRuns: 0, fault: null, failing: false, pending: 0, updateRequired: false, authError: null, rejected: [] };
const MINUTES = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  stored.clear();
  got.length = 0;
  saveSession({ token: 't', me: { userId: 'anna', name: 'Anna', role: 'admin', orgId: 'org-1', orgName: 'Lilla Kyrkan' } } as never);
});
afterEach(() => vi.useRealTimers());

describe('a device whose sync stands still', () => {
  it('tells the server so, and that it works again', async () => {
    let status: DbStatus = { ...synced, failedRuns: 1, pending: 2 };
    watchSync(async () => status);

    await vi.advanceTimersByTimeAsync(11 * MINUTES);
    status = synced;
    await vi.advanceTimersByTimeAsync(MINUTES);

    const report = { stack: null, where: '/presentations/*', version: appCommit(), ageMs: 0 };
    expect(got).toEqual([
      { ...report, kind: 'sync-stalled', message: 'sync-stalled: failing', numbers: { minutes: 10, pending: 2 } },
      { ...report, kind: 'sync-resumed', message: 'sync-resumed: failing', numbers: { minutes: 10, pending: 0 } },
    ]);
  });

  it('tells it once, though two of its tabs watch', async () => {
    const status = async () => ({ ...synced, pending: 2 });
    watchSync(status);
    watchSync(status);

    await vi.advanceTimersByTimeAsync(30 * MINUTES);

    expect(got).toHaveLength(1);
  });

  it('tells nothing when it is signed out', async () => {
    watchSync(async () => ({ ...synced, connected: false, authError: 'unauthenticated' }));

    await vi.advanceTimersByTimeAsync(30 * MINUTES);

    expect(got).toEqual([]);
  });

  it('goes on watching when the database\'s worker did not answer', async () => {
    let n = 0;
    watchSync(async () => {
      if (n++ === 0) throw new Error('database worker: failed to load');
      return { ...synced, pending: 1 };
    });

    await vi.advanceTimersByTimeAsync(12 * MINUTES);

    expect(got).toHaveLength(1);
  });
});
