// A server that takes a sync request and never answers it (SYNC-R54, issue 152): the real client, its real timers and real
// connections, through a proxy that goes quiet. Its limits are shortened here; how they are counted is patience.test.ts.
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PROTOCOL_VERSION, SCHEMA_VERSION } from '@gp/core';
import { Patience } from '@gp/sync/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, device,pokeProtocols, pokeUrl, waitFor, type Device } from './harness.ts';
import { syncFixture } from './sync-fixture.ts';

const PUSH = '/api/sync/push';
const PULL = '/api/sync/pull';
/** The quiet a request is allowed, in these tests. */
const QUIET_MS = 400;
/** What nothing waits for in a test that must not wait for it. */
const LONG_MS = 60_000;
/** The limit and the 5 to 7.5 s before the next try (SYNC-R48), and some. */
const BY_ITSELF_MS = 10_000;

type Trouble = 'never asked' | 'never answered' | 'slow';

/** A server that passes everything on to `target`, but for the next request of a path given trouble. */
async function proxy(target: string) {
  const next = new Map<string, Trouble>();
  const bodies: { path: string; body: string }[] = [];
  /** The answer a piece at a time, each well within QUIET_MS and all of them well past it. */
  const slowly = async (answer: IncomingMessage, res: ServerResponse) => {
    const all: Buffer[] = [];
    for await (const chunk of answer) all.push(chunk as Buffer);
    const body = Buffer.concat(all);
    res.writeHead(answer.statusCode!, { 'content-type': 'application/json' });
    const piece = Math.ceil(body.length / 8);
    for (let at = 0; at < body.length; at += piece) {
      await new Promise((r) => setTimeout(r, QUIET_MS / 4)); // the slow network itself, not a wait for something
      res.write(body.subarray(at, at + piece));
    }
    res.end();
  };
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const path = req.url!;
    bodies.push({ path, body: body.toString() });
    const trouble = next.get(path);
    next.delete(path);
    if (trouble === 'never asked') return;
    const on = request(target + path, { method: req.method, headers: req.headers }, (answer) => {
      if (trouble === 'never answered') return void answer.resume();
      if (trouble === 'slow') return void slowly(answer, res);
      res.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(res);
    });
    on.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** The next request of `path` gets this. */
    give: (path: string, trouble: Trouble) => void next.set(path, trouble),
    sent: (path: string) => bodies.filter((b) => b.path === path).map((b) => b.body),
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

describe('a sync request that is never answered', () => {
  const fx = syncFixture('node');
  let net: Awaited<ReturnType<typeof proxy>>;
  beforeEach(async () => void (net = await proxy(fx.h.url)));
  afterEach(async () => void (await net.close()));

  /** Bob's device behind the proxy, its socket open and its first sync done. */
  async function bobs(quietMs: number, hurriedMs = quietMs): Promise<Device> {
    const d = await device(fx.h, fx.org, 'bob', 'user', { url: net.url, patience: new Patience({ quietMs, hurriedMs }) });
    fx.track(d);
    await d.client.start({ url: pokeUrl(fx.h), protocols: pokeProtocols(fx.h, fx.org, 'bob') });
    await waitFor(async () => d.client.connected && !d.client.busy, 5000);
    return d;
  }
  const songs = async (d: Device) => (await d.client.dump()).songs.map((s) => s.id);
  async function changedElsewhere() {
    await fx.alice.client.mutate('createSong', { id: 'S9', name: 'Från en annan dator' });
    await fx.alice.client.sync();
  }

  it('is given up, and what was changed elsewhere arrives by itself', async () => {
    const bob = await bobs(QUIET_MS);
    net.give(PULL, 'never asked');

    await changedElsewhere();
    await waitFor(async () => (await songs(bob)).length > 0, BY_ITSELF_MS);

    expect([await songs(bob), bob.client.connected]).toEqual([['S9'], true]);
  });

  it('is a fault as no answer is, until the next try works', async () => {
    const bob = await bobs(QUIET_MS);
    const faults: (string | null)[] = [];
    bob.client.onStatus(() => faults.at(-1) !== bob.client.fault && faults.push(bob.client.fault));
    net.give(PULL, 'never asked');

    await bob.client.requestSync();
    await waitFor(async () => bob.client.fault === null, BY_ITSELF_MS);

    expect(faults.slice(-2)).toEqual(['offline', null]);
  });

  it('is sent again with the changes the server had taken, which it keeps once', async () => {
    const bob = await bobs(QUIET_MS);
    net.give(PUSH, 'never answered');

    await bob.client.mutate('createSong', { id: 'S9', name: 'Tagen men aldrig besvarad' });
    await bob.client.requestSync();
    await waitFor(async () => (await bob.client.pending()).length === 0, BY_ITSELF_MS);

    const [first, second] = net.sent(PUSH).map((b) => (JSON.parse(b) as { mutations: unknown }).mutations);
    const server = await fx.server();
    expect(second).toEqual(first);
    expect(server.changes.filter((c) => c.pk === 'S9')).toHaveLength(1);
    expect(bob.client.rejected).toEqual([]);
  });

  it('is kept once also when it is sent again while the server still works on it', async () => {
    const mutations = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, name: 'createSong', v: 1, args: { id: `S${i + 1}`, name: `Sång ${i + 1}` } }));
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: 'bobs-other-device', mutations };
    const push = () => api<{ lastMutationId: number; results: unknown[] }>(fx.h, 'POST', PUSH, { user: 'bob', org: fx.org, body });

    const answers = await Promise.all([push(), push()]);

    const { changes } = await fx.server();
    expect(answers.map((a) => a.body)).toEqual([1, 2].map(() => ({ lastMutationId: 20, results: [] })));
    expect(changes.filter((c) => c.tbl === 'songs')).toHaveLength(20);
  });

  it('is waited for as long as its answer comes, however slowly', async () => {
    const bob = await bobs(QUIET_MS);
    await changedElsewhere();
    await waitFor(async () => (await songs(bob)).length > 0 && !bob.client.busy, BY_ITSELF_MS);
    const before = net.sent(PULL).length;
    net.give(PULL, 'slow');

    const started = performance.now();
    await bob.client.sync();

    expect(performance.now() - started).toBeGreaterThan(QUIET_MS);
    expect(net.sent(PULL).length - before).toBe(1);
  });

  it('is not waited out once somebody asks for a sync now', async () => {
    const bob = await bobs(LONG_MS, 50);
    await bob.client.mutate('createSong', { id: 'S9', name: 'Väntar' });
    net.give(PUSH, 'never asked');
    void bob.client.requestSync();
    await waitFor(async () => net.sent(PUSH).length === 1, 5000);

    await bob.client.requestSync({ now: true });

    expect([await bob.client.pending(), (await fx.server()).tables.songs.map((s) => s.id)]).toEqual([[], ['S9']]);
  });
});
