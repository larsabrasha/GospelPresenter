// A church's time zone (docs/planning.md, "Time zone"): an Admin chooses an IANA zone; a wall clock in it is an
// instant, summer time counted.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';
import { dayIn, instantOf } from '../../src/time-zone.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const member: MutatorCtx = { userId: 'm', role: 'user', now: 1000 };

/** An organisation's database in memory, migrated by the core. */
function org(): MutationDb & { zone: () => Promise<string> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, zone: () => core.view<string>('timeZoneView', {}, async (sql, params) => rows(sql, params)) };
}

/** Minutes since 1970 of a wall clock, counted as if UTC. */
const wall = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 60_000;

describe('time zone', () => {
  it('is Stockholm while the church has chosen none', async () => {
    const o = org();

    const zone = await o.zone();

    expect(zone).toBe('Europe/Stockholm');
  });

  it("is the one an Admin chose", async () => {
    const o = org();

    await runMutation(o, 'setTimeZone', { zone: 'America/Chicago' }, admin);

    expect(await o.zone()).toBe('America/Chicago');
  });

  it('refuses a name that is no zone', async () => {
    const o = org();

    await expect(runMutation(o, 'setTimeZone', { zone: 'Europe/Atlantis' }, admin)).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it('is not a member’s to change', async () => {
    const o = org();

    await expect(runMutation(o, 'setTimeZone', { zone: 'America/Chicago' }, member)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('a wall clock as an instant', () => {
  it('counts a zone ahead of UTC', () => {
    const at = instantOf(wall(2026, 12, 6, 11), 'Europe/Stockholm');

    expect(new Date(at).toISOString()).toBe('2026-12-06T10:00:00.000Z');
  });

  it('counts a zone behind UTC across midnight', () => {
    const at = instantOf(wall(2026, 12, 6, 20), 'America/Los_Angeles');

    expect(new Date(at).toISOString()).toBe('2026-12-07T04:00:00.000Z');
  });

  it('takes a time the clock skips as the hour after', () => {
    const at = instantOf(wall(2026, 3, 29, 2, 30), 'Europe/Stockholm');

    expect(new Date(at).toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('takes a time the clock shows twice as the second', () => {
    const at = instantOf(wall(2026, 10, 25, 2, 30), 'Europe/Stockholm');

    expect(new Date(at).toISOString()).toBe('2026-10-25T01:30:00.000Z');
  });

  it("gives the day on the zone's clock, not UTC's", () => {
    const day = dayIn('America/Chicago', Date.UTC(2026, 11, 7, 3));

    expect(day).toBe('2026-12-06');
  });

  it('counts a zone of half hours', () => {
    const at = instantOf(wall(2026, 12, 6, 11), 'Asia/Kolkata');

    expect(new Date(at).toISOString()).toBe('2026-12-06T05:30:00.000Z');
  });
});
