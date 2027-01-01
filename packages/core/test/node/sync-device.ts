// A device for the sync driver's tests (`syncStepView`): its database on node:sqlite, its queue, and its events in turn.
import { DatabaseSync } from 'node:sqlite';
import type { MutatorCtx } from '@gp/core';
import { Core, type Rows } from '../../src/core.ts';

export const admin: MutatorCtx = { userId: 'u', role: 'admin', now: 1000 };

interface Effect {
  type: string;
  path?: string;
  body?: string;
  name?: string;
  ms?: number;
}
export interface Step {
  state: unknown;
  effects: Effect[];
}

/** A device's database, opened for sync as the shells open it, and the driver's first state. */
export async function device() {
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
  /** Gives the driver events in turn from `state`, and answers with the last step. */
  const after = async (state: unknown, ...events: object[]) => {
    let s: Step = { state, effects: [] };
    for (const e of events) s = await step(s.state, e);
    return s;
  };
  const { state } = await core.view<Step>('syncStepView', { init: {} }, rows);
  return { db, core, rows, step, after, state };
}

/** `n` changes in the queue, written as the core queues them. */
export function queued(db: DatabaseSync, n: number) {
  const insert = db.prepare('INSERT INTO _mutation (id, name, v, args) VALUES (?, ?, 1, ?)');
  for (let id = 1; id <= n; id++) insert.run(id, 'createPresentation', JSON.stringify({ id: `p${id}`, name: `P${id}` }));
}

export const offline = { type: 'failed', error: 'offline' };
export const answered = (status: number, error = 'x') => ({ type: 'answer', status, body: { error } });
export const lastPage = { type: 'answer', status: 200, body: { cookie: 'c1', lastMutationId: 0, more: false } };

/** A device whose socket is open and whose first sync went well. */
export async function online() {
  const d = await device();
  const { state } = await d.after(d.state, { type: 'start' }, { type: 'socketOpened' }, lastPage, { type: 'rebased' });
  return { ...d, state };
}
