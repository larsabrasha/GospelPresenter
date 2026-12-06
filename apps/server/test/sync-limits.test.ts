// The sync engine's bounds (packages/sync/src/server/engine.ts): a pull page ends at a byte budget, a push applies at
// most PUSH_MAX mutations, and a client's results are its own user's and go once it has seen them.
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, PUSH_MAX, SCHEMA_VERSION, type MutatorCtx, type PullResponse, type PushMutation, type PushResponse } from '@gp/core';
import { handlePull, handlePush, PULL_BYTES, type OrgStore } from '@gp/sync/server';
import { nodeOrgStore, openSqlite } from '@gp/server/node';

const alice: MutatorCtx = { userId: 'alice', role: 'admin' };
const bob: MutatorCtx = { userId: 'bob', role: 'admin' };
const wire = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION };

const newStore = () => nodeOrgStore(openSqlite(':memory:', 'node:sqlite'));

/** A slideshow row of about `chars` characters, written past the mutators (as a row from before their cap). */
function bigSlide(store: OrgStore, id: string, chars: number) {
  store.query('INSERT INTO custom_slides (id, name, pages, created_at, updated_at) VALUES (?, ?, ?, 0, 0)', [id, id, `["${'x'.repeat(chars)}"]`]);
}

function pull(store: OrgStore, ctx: MutatorCtx, clientId: string, cookie: string | null = null, lastMutationId = 0): PullResponse {
  const res = handlePull(store, ctx, { ...wire, clientId, cookie, lastMutationId });
  if (res.status !== 200) throw new Error(`pull ${res.status}`);
  return res.body;
}

async function push(store: OrgStore, ctx: MutatorCtx, clientId: string, mutations: PushMutation[]): Promise<PushResponse> {
  const res = await handlePush(store, ctx, { ...wire, clientId, mutations });
  if (res.status !== 200) throw new Error(`push ${res.status}`);
  return res.body;
}

const slidesIn = (page: PullResponse) => page.patch.flatMap((op) => (op.op === 'put' && op.tbl === 'custom_slides' ? [op.row.id] : []));
const presentation = (id: number, name = `P${id}`): PushMutation => ({ id, name: 'createPresentation', v: 1, args: { id: `P${id}`, name } });
const refused = (id: number): PushMutation => ({ id, name: 'probeWriteThenThrow', v: 1, args: { songId: 'GHOST' } });

describe('sync limits', () => {
  it('a pull page ends at the row that takes it past the byte budget, and the next page goes on after it', () => {
    const store = newStore();
    for (const id of ['A', 'B', 'C']) bigSlide(store, id, PULL_BYTES * 0.6);

    const first = pull(store, alice, 'c1');
    const second = pull(store, alice, 'c1', first.cookie);

    expect([slidesIn(first), first.more, slidesIn(second), second.more]).toEqual([['A', 'B'], true, ['C'], false]);
  });

  it('a row larger than the whole budget still goes, in a page of its own', () => {
    const store = newStore();
    bigSlide(store, 'A', PULL_BYTES * 1.5);
    bigSlide(store, 'B', 10);

    const first = pull(store, alice, 'c1');

    expect([slidesIn(first), first.more]).toEqual([['A'], true]);
  });

  it('a push applies at most PUSH_MAX mutations and says how far it got', async () => {
    const store = newStore();
    const mutations = Array.from({ length: PUSH_MAX + 5 }, (_, i) => presentation(i + 1));

    const res = await push(store, alice, 'c1', mutations);

    expect([res.lastMutationId, store.query('SELECT count(*) AS n FROM presentations')[0]!.n]).toEqual([PUSH_MAX, PUSH_MAX]);
  });

  it('the rest of a push cut at PUSH_MAX lands with the next push of the same queue', async () => {
    const store = newStore();
    const mutations = Array.from({ length: PUSH_MAX + 5 }, (_, i) => presentation(i + 1));
    await push(store, alice, 'c1', mutations);

    const res = await push(store, alice, 'c1', mutations);

    expect([res.lastMutationId, store.query('SELECT count(*) AS n FROM presentations')[0]!.n]).toEqual([PUSH_MAX + 5, PUSH_MAX + 5]);
  });

  it("a pull deletes its client's results at or below the lastMutationId it has seen", async () => {
    const store = newStore();
    await push(store, alice, 'c1', [refused(1), refused(2)]);

    pull(store, alice, 'c1', null, 1);

    expect(store.query("SELECT mutation_id FROM sync_mutation_result WHERE client_id = 'c1'")).toEqual([{ mutation_id: 2 }]);
  });

  it("a pull naming another user's client gets none of its results and no lastMutationId", async () => {
    const store = newStore();
    await push(store, alice, 'c1', [refused(1)]);

    const page = pull(store, bob, 'c1');

    expect([page.results, page.lastMutationId]).toEqual([[], 0]);
  });
});
