// Sync as properties (docs/robustness-testing.md, step 1): any edits on three devices, in any order, with the network
// failing between them (offline, a lost push or pull response, a push sent twice, the Node server restarted), end
// with every device and the server holding the same rows. A failure prints fast-check's seed and path; set
// GP_SYNC_SEED and GP_SYNC_PATH to run that case again, GP_SYNC_RUNS for more runs.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { device, serverDump, setRole, startAdapter, type Device, type Harness } from './harness.ts';
import { adapters } from './sync-fixture.ts';
import { play, steps, tolerate, type Step } from './sync-steps.ts';

const RUNS = Number(process.env.GP_SYNC_RUNS ?? 12);
const replay = process.env.GP_SYNC_SEED ? { seed: Number(process.env.GP_SYNC_SEED), path: process.env.GP_SYNC_PATH } : {};

describe.each(adapters)('%s adapter: sync properties', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  /** A new organisation with an admin and two users, songs S1–S4 and presentation P with items I1 and I2, synced. */
  async function church(): Promise<{ org: string; ds: Device[] }> {
    const org = `org-${crypto.randomUUID()}`;
    const roles = [['alice', 'admin'], ['bob', 'user'], ['carol', 'user']] as const;
    for (const [user, role] of roles) await setRole(h, user, org, role);
    const ds = await Promise.all(roles.map(([user, role]) => device(h, org, user, role)));
    const [alice] = ds;
    for (const n of [1, 2, 3, 4]) await alice!.client.mutate('createSong', { id: `S${n}`, name: `Song ${n}` });
    await alice!.client.mutate('createPresentation', { id: 'P', name: 'Sunday' });
    await alice!.client.mutate('addSongToPresentation', { itemId: 'I1', presentationId: 'P', songId: 'S1' });
    await alice!.client.mutate('addSongToPresentation', { itemId: 'I2', presentationId: 'P', songId: 'S2' });
    for (const d of ds) await d.client.sync();
    return { org, ds };
  }

  /** The network back for everyone, then syncs until no device has anything left to send. */
  async function settle(ds: Device[]) {
    for (const d of ds) Object.assign(d.net, { online: true, loseNextPushResponse: false, loseNextPullResponse: false, sendNextPushTwice: false });
    for (let round = 0; round < 5; round++) {
      for (const d of ds) await tolerate(() => d.client.sync());
      for (const d of ds) await tolerate(() => d.client.pull());
      if ((await Promise.all(ds.map((d) => d.client.pending()))).every((p) => p.length === 0)) return;
    }
  }

  it(
    'any edits on three devices, with the network failing between them, end with the same rows everywhere',
    async () => {
      await fc.assert(
        fc.asyncProperty(steps({ restart: !!h.restart, losePull: true }, 30), async (list: Step[]) => {
          const { org, ds } = await church();
          try {
            await play(h, ds, list);
            await settle(ds);

            const server = await serverDump(h, org, 'alice');
            for (const d of ds) {
              expect(await d.client.pending()).toEqual([]);
              expect(JSON.stringify(await d.client.dump())).toBe(JSON.stringify(server.tables));
            }
            // A refusal is a mutator's code (`not-found`, `invalid-args`, …), never an exception the server caught.
            expect(ds.flatMap((d) => d.client.rejected.map((r) => r.error)).filter((e) => e.startsWith('error:'))).toEqual([]);
            const seqs = server.changes.map((c) => c.seq);
            expect(seqs).toEqual(seqs.toSorted((a, b) => a - b).filter((s, i, all) => i === 0 || s !== all[i - 1]));
            // Settled: another round changes nothing on the server.
            await settle(ds);
            expect(await serverDump(h, org, 'alice')).toEqual(server);
          } finally {
            for (const d of ds) await d.client.close();
          }
        }),
        { numRuns: RUNS, ...replay },
      );
    },
    300_000,
  );

  /** The church's rows on the server after the steps, with the server's clock (a time in ms, alone or in an id such as `P@…`) left out. */
  async function outcome(list: Step[], faults: boolean) {
    const { org, ds } = await church();
    try {
      await play(h, ds, list, faults);
      await settle(ds);
      return JSON.parse(JSON.stringify((await serverDump(h, org, 'alice')).tables), (_, v) =>
        typeof v === 'number' && v > 1e12 ? 0 : typeof v === 'string' ? v.replace(/\d{13}/g, 'T') : v,
      );
    } finally {
      for (const d of ds) await d.client.close();
    }
  }

  // Convergence cannot see a mutation run twice: the devices follow the server. A run without the faults can.
  it(
    'a push whose answer is lost, or that is sent twice, changes the rows as one push does',
    async () => {
      await fc.assert(
        fc.asyncProperty(steps({ restart: false, losePull: false }, 30), async (list: Step[]) => {
          expect(await outcome(list, true)).toEqual(await outcome(list, false));
        }),
        { numRuns: RUNS, ...replay },
      );
    },
    300_000,
  );
});
