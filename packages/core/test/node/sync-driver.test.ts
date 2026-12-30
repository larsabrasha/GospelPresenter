// The core's sync driver (`syncStepView`, crates/gp-core/src/sync_driver.rs) where it reads the device's database:
// the requests it hands the shell. Its rules alone are its Rust tests; push and pull against a server, the sync tests
// of apps/server and crates/gp-core/parity/sync/check.mjs.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { PUSH_BATCH, SCHEMA_VERSION, type MutatorCtx } from '@gp/core';
import { Core, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'u', role: 'admin', now: 1000 };

interface Effect {
  type: string;
  path?: string;
  body?: string;
}
interface Step {
  state: unknown;
  effects: Effect[];
}

/** A device's database, opened for sync as the shells open it, and the driver's first state. */
async function device() {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  await core.run('syncOpen', { clientId: 'device-1' }, admin, rows);
  const step = (state: unknown, event: object) => core.view<Step>('syncStepView', { state, event }, rows);
  const { state } = await core.view<Step>('syncStepView', { init: {} }, rows);
  return { db, core, rows, step, state };
}

/** `n` changes in the queue, written as the core queues them. */
function queued(db: DatabaseSync, n: number) {
  const insert = db.prepare('INSERT INTO _mutation (id, name, v, args) VALUES (?, ?, 1, ?)');
  for (let id = 1; id <= n; id++) insert.run(id, 'createPresentation', JSON.stringify({ id: `p${id}`, name: `P${id}` }));
}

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
