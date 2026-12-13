// Copying a presentation's items into a template or out of one (src/mutators/templates.ts), where the copies' ids come
// from the client: one that is taken is a refusal with its code, not a database's error (found by fuzz-mutators).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'u', role: 'admin', now: 1000 };

/** An organisation in memory with song S and presentation P holding item I, and a mutator's answer: ok or its code. */
async function org() {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[]) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const say = (name: string, args: unknown) => runMutation({ core, rows }, name, args, admin).then(() => 'ok', (e: { code?: string; message: string }) => e.code ?? e.message);
  await say('createSong', { id: 'S', name: 'Psalm' });
  await say('createPresentation', { id: 'P', name: 'Söndag' });
  await say('addSongToPresentation', { itemId: 'I', presentationId: 'P', songId: 'S' });
  return { db, say };
}

describe('copied items', () => {
  it('refuses a template whose copy takes an item id already used, and saves nothing', async () => {
    const { db, say } = await org();

    const said = await say('saveAsTemplate', { id: 'T', presentationId: 'P', name: 'Mall', items: [{ from: 'I', id: 'I' }] });

    expect([said, db.prepare("SELECT id FROM presentations WHERE id = 'T'").all()]).toEqual(['invalid-args', []]);
  });

  it('refuses a template whose copies take one id twice', async () => {
    const { say } = await org();
    await say('addSongToPresentation', { itemId: 'I2', presentationId: 'P', songId: 'S' });

    const said = await say('saveAsTemplate', { id: 'T', presentationId: 'P', name: 'Mall', items: [{ from: 'I', id: 'C' }, { from: 'I2', id: 'C' }] });

    expect(said).toBe('invalid-args');
  });
});
