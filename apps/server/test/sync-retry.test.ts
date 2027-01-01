// A sync that fails while the poke socket stays open is tried again by itself (SYNC-R48, issue 135): the real client, its
// real timers and a real socket, on one adapter, as the server does nothing of its own here. When the next try comes, and
// what is not tried again, are the driver's own tests (packages/core/test/node/sync-driver.test.ts).
import { describe, expect, it } from 'vitest';
import { device, pokeProtocols, pokeUrl, waitFor, type Device } from './harness.ts';
import { syncFixture } from './sync-fixture.ts';

/** SYNC-R48's ten seconds. */
const PROMPTLY_MS = 10_000;

describe('a sync that fails with the poke socket open', () => {
  const fx = syncFixture('node');

  /** `d` with its socket open and its first sync done. */
  async function connected(d: Device) {
    await d.client.start({ url: pokeUrl(fx.h), protocols: pokeProtocols(fx.h, fx.org, d.user) });
    await waitFor(async () => d.client.connected && !d.client.busy, 5000);
  }

  const songs = async () => (await fx.server()).tables.songs.map((s) => s.id);

  it('sends a change made during a short network drop within ten seconds, with nothing else to wake it', async () => {
    await connected(fx.bob);
    fx.bob.net.online = false;
    await fx.bob.client.mutate('createSong', { id: 'S9', name: 'Under avbrottet' });
    await fx.bob.client.requestSync();

    fx.bob.net.online = true;
    await waitFor(async () => (await fx.bob.client.pending()).length === 0, PROMPTLY_MS);

    expect([fx.bob.client.connected, await songs()]).toEqual([true, ['S9']]);
  });

  it('tells its listeners of the fault, and that it is over once the next try works', async () => {
    await connected(fx.bob);
    const faults: (string | null)[] = [];
    fx.bob.client.onStatus(() => faults.at(-1) !== fx.bob.client.fault && faults.push(fx.bob.client.fault));

    fx.bob.net.online = false;
    await fx.bob.client.requestSync();
    fx.bob.net.online = true;
    await waitFor(async () => fx.bob.client.fault === null, PROMPTLY_MS);

    expect(faults.slice(-2)).toEqual(['offline', null]);
  });

  it('sends a change whose file could not be uploaded within ten seconds, though the sync itself went well', async () => {
    let uploads = 0;
    const d = await device(fx.h, fx.org, 'bob', 'user', { beforePush: async () => (uploads++ === 0 ? 0 : undefined) });
    fx.track(d);
    await connected(d);
    await d.client.mutate('createSong', { id: 'S9', name: 'Väntar på sin fil' });
    await d.client.requestSync();

    await waitFor(async () => (await d.client.pending()).length === 0, PROMPTLY_MS);

    expect([uploads, await songs()]).toEqual([2, ['S9']]);
  });
});
