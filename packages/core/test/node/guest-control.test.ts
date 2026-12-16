// Styrning utan konto (spec 04 LIVE-R63): an organisation setting, off until an Admin turns it on.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const member: MutatorCtx = { userId: 'm', role: 'user', now: 1000 };

/** An organisation's database in memory, migrated by the core. */
function org(): MutationDb & { on: () => Promise<boolean> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, on: () => core.view<boolean>('guestControlView', {}, async (sql, params) => rows(sql, params)) };
}

describe('Styrning utan konto', () => {
  it('LIVE-R63: is off while no Admin has turned it on', async () => {
    const o = org();

    const on = await o.on();

    expect(on).toBe(false);
  });

  it('LIVE-R63: is on once an Admin turns it on, and off again', async () => {
    const o = org();

    await runMutation(o, 'setGuestControl', { on: true }, admin);
    const turnedOn = await o.on();
    await runMutation(o, 'setGuestControl', { on: false }, admin);

    expect([turnedOn, await o.on()]).toEqual([true, false]);
  });

  it('LIVE-R63: is not a member’s to change', async () => {
    const o = org();

    await expect(runMutation(o, 'setGuestControl', { on: true }, member)).rejects.toMatchObject({ code: 'forbidden' });
  });
});
