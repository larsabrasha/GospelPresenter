// The core's sync driver (`syncStepView`, crates/gp-core/src/sync_driver.rs) where it reads the device's database:
// the requests it hands the shell. Its rules alone are its Rust tests; push and pull against a server, the sync tests
// of apps/server and crates/gp-core/parity/sync/check.mjs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSH_BATCH, SCHEMA_VERSION } from '@gp/core';
import { admin, answered, device, lastPage, offline, online, queued, type Step } from './sync-device.ts';

const posted = (s: Step) => {
  const post = s.effects.find((e) => e.type === 'post');
  return post && { path: post.path, body: JSON.parse(post.body!) as Record<string, unknown> };
};

describe('syncStepView', () => {
  it('pushes the queue with each change as the core queued it', async () => {
    const d = await device();
    await d.core.run('syncMutate', { mutator: 'createPresentation', args: '{"id":"p1","name":"Söndag"}' }, admin, d.rows);

    const s = await d.step(d.state, { type: 'sync' });

    expect(posted(s)).toEqual({
      path: '/api/sync/push',
      body: { protocol: 1, schemaVersion: SCHEMA_VERSION, clientId: 'device-1', mutations: [{ id: 1, name: 'createPresentation', v: 1, args: { id: 'p1', name: 'Söndag' } }] },
    });
  });

  it('pulls at once when the queue is empty', async () => {
    const d = await device();

    const s = await d.step(d.state, { type: 'sync' });

    expect(posted(s)).toEqual({ path: '/api/sync/pull', body: { protocol: 1, schemaVersion: SCHEMA_VERSION, clientId: 'device-1', cookie: null, lastMutationId: 0 } });
  });

  it('pulls the page after one with more from its cookie', async () => {
    const d = await device();
    const first = await d.step(d.state, { type: 'sync' });

    const s = await d.step(first.state, { type: 'answer', status: 200, body: { cookie: 'c7', lastMutationId: 0, more: true, patch: [], results: [], clear: false } });

    expect([s.effects[0]?.type, posted(s)?.body.cookie]).toEqual(['keepPage', 'c7']);
  });

  it("reads a native shell's answer from its text", async () => {
    const d = await device();
    const first = await d.step(d.state, { type: 'sync' });

    const s = await d.step(first.state, { type: 'answer', status: 426, text: '{"error":"update-required","minimumProtocol":2}' });

    expect((s.state as { stopped: string }).stopped).toBe('update-required');
  });

  it('pushes at most PUSH_BATCH changes at a time', async () => {
    const d = await device();
    queued(d.db, PUSH_BATCH + 1);

    const s = await d.step(d.state, { type: 'sync' });

    expect((posted(s)?.body.mutations as unknown[] | undefined)?.length).toBe(PUSH_BATCH);
  });

  it('pushes the rest of a long queue after the server took the first batch, before it pulls', async () => {
    const d = await device();
    queued(d.db, PUSH_BATCH + 1);
    const first = await d.step(d.state, { type: 'sync' });

    const s = await d.step(first.state, { type: 'answer', status: 200, body: { lastMutationId: PUSH_BATCH, results: [] } });

    expect([posted(s)?.path, (posted(s)?.body.mutations as { id: number }[] | undefined)?.map((m) => m.id)]).toEqual(['/api/sync/push', [PUSH_BATCH + 1]]);
  });

  it("pushes only the first changes of the queue that the shell's uploads let go", async () => {
    const d = await device();
    queued(d.db, 5);
    const waiting = await d.step({ ...(d.state as object), hooks: true }, { type: 'sync' });

    const s = await d.step(waiting.state, { type: 'pushLimit', limit: 2 });

    expect((posted(s)?.body.mutations as { id: number }[] | undefined)?.map((m) => m.id)).toEqual([1, 2]);
  });

  it('pulls after a cut push the server took none of, rather than pushing it again', async () => {
    const d = await device();
    queued(d.db, PUSH_BATCH + 1);
    const first = await d.step(d.state, { type: 'sync' });

    const s = await d.step(first.state, { type: 'answer', status: 200, body: { lastMutationId: 0, results: [] } });

    expect(posted(s)?.path).toBe('/api/sync/pull');
  });

  it('sends the protocol the shell was opened with', async () => {
    const d = await device();
    const { state } = await d.core.view<Step>('syncStepView', { init: { protocol: 0 } }, d.rows);

    const s = await d.step(state, { type: 'sync' });

    expect(posted(s)?.body.protocol).toBe(0);
  });

  it('is not unreachable while its socket is still opening', async () => {
    const d = await device();

    const s = await d.step(d.state, { type: 'start' });

    expect(s.state).toMatchObject({ socket: 'opening', connected: false, unreachable: false });
  });

  it('is unreachable once a try to open its socket fails, until one opens', async () => {
    const d = await device();
    const opening = await d.step(d.state, { type: 'start' });

    const failed = await d.step(opening.state, { type: 'socketClosed' });
    const again = await d.step(failed.state, { type: 'timer', name: 'reconnect' });
    const opened = await d.step(again.state, { type: 'socketOpened' });

    expect(failed.state).toMatchObject({ connected: false, unreachable: true });
    expect(again.state).toMatchObject({ socket: 'opening', unreachable: true });
    expect(opened.state).toMatchObject({ connected: true, unreachable: false });
  });

  it('counts the runs that fail, through a state given back, until one goes all the way', async () => {
    const d = await device();
    const failing = async (state: unknown, answer: object) => (await d.step((await d.step(state, { type: 'sync' })).state, answer)).state;

    const once = await failing(d.state, { type: 'answer', status: 500, body: null });
    const twice = await failing(JSON.parse(JSON.stringify(once)), { type: 'failed', error: 'offline' });
    const pulled = await failing(twice, { type: 'answer', status: 200, body: { cookie: 'c1', lastMutationId: 0, more: false, patch: [], results: [], clear: false } });
    const whole = await d.step(pulled, { type: 'rebased' });

    expect([once, twice, pulled, whole.state].map((s) => (s as { failedRuns: number }).failedRuns)).toEqual([1, 2, 2, 0]);
  });

  it('counts none failed in a state of before they were counted', async () => {
    const d = await device();
    const { failedRuns: _, ...before } = d.state as Record<string, unknown>;

    const s = await d.step(before, { type: 'sync' });

    expect(s.state).toMatchObject({ failedRuns: 0 });
  });

  it('is not unreachable when an open socket closes: it is tried again first', async () => {
    const d = await device();
    const opening = await d.step(d.state, { type: 'start' });
    const opened = await d.step(opening.state, { type: 'socketOpened' });

    const closed = await d.step(opened.state, { type: 'socketClosed' });

    expect(closed.state).toMatchObject({ connected: false, unreachable: false });
  });
});

// SYNC-R54, issue 152: one sync runs at a time, so a request never answered holds the next ones back.
describe('a server gone quiet', () => {
  const types = (s: Step) => s.effects.map((e) => e.type);
  const openingTimer = { type: 'timer', name: 'opening' };

  it('has its request hurried when a person asks for a sync, which then follows', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, { type: 'sync', now: true });

    expect([types(s), s.state]).toMatchObject([['hurry', 'queued'], { again: { push: true, pull: true } }]);
  });

  it('has its request hurried when the device has a new connection', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, { type: 'socketClosed' }, { type: 'timer', name: 'reconnect' }, { type: 'socketOpened' });

    expect(types(s)).toEqual(['hurry', 'queued']);
  });

  it('is not hurried by a change or a poke, which come often', async () => {
    const d = await online();

    const changed = await d.after(d.state, { type: 'sync' }, { type: 'sync' });
    const poked = await d.step(changed.state, { type: 'poke' });

    expect([types(changed), types(poked)]).toEqual([['queued'], ['queued']]);
  });

  it('is not hurried twice in one sync, nor in the one begun in its place, but again after that', async () => {
    const d = await online();
    const now = { type: 'sync', now: true };

    const first = await d.after(d.state, { type: 'sync' }, now);
    const same = await d.step(first.state, now);
    const inItsPlace = await d.after(same.state, offline, now);
    const after = await d.after(inItsPlace.state, lastPage, { type: 'rebased' }, now);

    expect([first, same, inItsPlace, after].map((s) => types(s).includes('hurry'))).toEqual([true, false, false, true]);
  });

  it('has nothing to hurry while the device is idle', async () => {
    const d = await online();

    const s = await d.step(d.state, { type: 'sync', now: true });

    expect(types(s)).not.toContain('hurry');
  });

  it('is unreachable once its socket has not opened in time, and the socket is tried again', async () => {
    const d = await device();

    const late = await d.after(d.state, { type: 'start' }, openingTimer);
    const after = await d.step(late.state, offline);

    expect([types(late)[0], late.state]).toMatchObject(['closeSocket', { socket: 'closed', unreachable: true, busy: true }]);
    expect(after.effects).toContainEqual({ type: 'timer', name: 'reconnect', ms: 3_000 });
  });

  it('is not found unreachable by that time once its socket has opened', async () => {
    const d = await online();

    const s = await d.step(d.state, openingTimer);

    expect([s.effects, s.state]).toMatchObject([[], { connected: true, unreachable: false }]);
  });
});

// SYNC-R48, issue 135: with its socket open nothing else would wake the device before the poll.
describe('a failed sync tried again', () => {
  afterEach(() => void vi.restoreAllMocks());

  const retryTimer = { type: 'timer', name: 'retry' };
  /** How long the step says to wait before the next try; undefined when none is to come. */
  const wait = (s: Step) => s.effects.find((e) => e.type === 'timer' && e.name === 'retry')?.ms;

  it.each([
    ['the network was away', offline],
    ['the server failed', answered(500)],
    ['the server asked for a pause', answered(429)],
  ])('comes within ten seconds when %s', async (_, failure) => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, failure);

    expect(wait(s)).toBeGreaterThanOrEqual(5_000);
    expect(wait(s)).toBeLessThan(10_000);
  });

  it('pushes the queue again when its time comes', async () => {
    const d = await online();
    queued(d.db, 1);

    const s = await d.after(d.state, { type: 'sync' }, offline, retryTimer);

    expect(posted(s)?.path).toBe('/api/sync/push');
  });

  it('waits twice as long each time, and leaves it to the poll after six tries', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const d = await online();
    const waits: (number | undefined)[] = [];

    let s = await d.after(d.state, { type: 'sync' }, offline);
    for (waits.push(wait(s)); wait(s) !== undefined; waits.push(wait(s))) s = await d.after(s.state, retryTimer, offline);

    expect(waits).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000, undefined]);
  });

  it('waits up to half as much more by chance, so devices that failed together do not ask together', async () => {
    const d = await online();
    const failing = await d.after(d.state, { type: 'sync' });
    const random = vi.spyOn(Math, 'random');

    const waits = [];
    for (const chance of [0, 0.5, 0.9]) {
      random.mockReturnValue(chance);
      waits.push(wait(await d.after(failing.state, offline)));
    }

    expect(waits).toEqual([5_000, 6_250, 7_250]);
  });

  const poll = { type: 'timer', name: 'poll' };

  it.each([
    ['a change or "Synka nu" asked for a sync', [{ type: 'sync' }]],
    ['the server signalled a change', [{ type: 'poke' }]],
    ['the socket was opened anew', [{ type: 'socketClosed' }, { type: 'timer', name: 'reconnect' }, { type: 'socketOpened' }]],
    ['a sync went well', [poll, lastPage, { type: 'rebased' }, poll]],
  ])('starts over from the shortest wait once %s', async (_, events) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const d = await online();
    const long = await d.after(d.state, { type: 'sync' }, offline, retryTimer, offline, retryTimer, offline);

    const s = await d.after(long.state, ...events, offline);

    expect([wait(long), wait(s)]).toEqual([20_000, 5_000]);
  });

  it('comes again after a poll that failed, once a fault that used up every try is over', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const d = await online();
    const tries = Array.from({ length: 6 }, () => [retryTimer, offline]).flat();
    const usedUp = await d.after(d.state, { type: 'sync' }, offline, ...tries);

    const s = await d.after(usedUp.state, poll, lastPage, { type: 'rebased' }, poll, offline);

    expect([wait(usedUp), wait(s)]).toEqual([undefined, 5_000]);
  });

  it('goes on from the same wait after a poll that failed too', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const d = await online();
    const long = await d.after(d.state, { type: 'sync' }, offline, retryTimer, offline, retryTimer, offline);

    const s = await d.after(long.state, poll, offline);

    expect(wait(s)).toBe(20_000);
  });

  it.each([
    [400, 'mutation-gap'],
    [403, 'client-belongs-to-another-user'],
    [413, 'too-large'],
  ])('does not come after a refusal (%i %s)', async (status, error) => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, answered(status, error));

    expect([s.state, wait(s)]).toMatchObject([{ busy: false, failedRuns: 1 }, undefined]);
  });

  it('does not come once the server has stopped the device', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, answered(401, 'unauthenticated'));

    expect(wait(s)).toBeUndefined();
  });

  it('does not come after a rebase that failed, which is no matter of the network', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, lastPage, { type: 'failed', error: 'constraint' });

    expect(wait(s)).toBeUndefined();
  });

  it('leaves it to the reconnect when the socket is closed too', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, { type: 'socketClosed' }, offline);

    expect(wait(s)).toBeUndefined();
  });

  it('starts no second sync when its time comes during another', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, offline, { type: 'sync' }, retryTimer);

    expect([s.state, s.effects]).toMatchObject([{ busy: true, again: null }, []]);
  });

  it('asks for nothing when its time comes after a sync that went well', async () => {
    const d = await online();

    const s = await d.after(d.state, { type: 'sync' }, offline, { type: 'poke' }, lastPage, { type: 'rebased' }, retryTimer);

    expect([s.state, s.effects]).toMatchObject([{ busy: false }, []]);
  });

  it('comes for changes whose files could not be sent, though the sync went well', async () => {
    const d = await online();
    queued(d.db, 1);

    const s = await d.after({ ...(d.state as object), hooks: true }, { type: 'sync' }, { type: 'pushLimit', limit: 0, held: true }, lastPage, { type: 'rebased' });

    expect(wait(s)).toBeLessThan(10_000);
  });

  it('waits longer each time also for such changes, though each sync went well', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const d = await online();
    queued(d.db, 1);
    const heldBack = [{ type: 'pushLimit', limit: 0, held: true }, lastPage, { type: 'rebased' }];

    const s = await d.after({ ...(d.state as object), hooks: true }, { type: 'sync' }, ...heldBack, retryTimer, ...heldBack);

    expect(wait(s)).toBe(10_000);
  });
});
