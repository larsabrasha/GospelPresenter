// A poke while one of the organisation's poke sockets is closing, on every adapter: the others get theirs, and the push
// that caused it is answered and done with to the end.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MUTATOR_VERSIONS, PROTOCOL_VERSION, SCHEMA_VERSION, type KioskRow, type KioskStart } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, pokeProtocols, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { QuietSocket } from './quiet-socket.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

describe.each(adapters)('%s adapter: a poke while a poke socket is closing', (adapterName) => {
  let h: Harness;
  let org: string;
  let code: string;
  let id = 0;
  const open: QuietSocket[] = [];

  async function pokes(protocols: string[]): Promise<QuietSocket> {
    const s = await QuietSocket.open(h, '/api/sync/poke?clientId=' + crypto.randomUUID(), protocols);
    open.push(s);
    return s;
  }
  /** A kiosk's poke socket, closed by the server as the kiosk is disconnected, and the close not answered. */
  async function closing(): Promise<void> {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    const s = await pokes(socketProtocols({ token: a.token }));
    await api(h, 'DELETE', `/api/kiosks/${c.body.kiosk.id}`, { user: 'anna', org });
    await s.closed();
  }
  const push = (name: keyof typeof MUTATOR_VERSIONS, args: unknown) =>
    api<{ results: unknown[] }>(h, 'POST', '/api/sync/push', {
      user: 'anna',
      org,
      body: { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: `anna-${org}`, mutations: [{ id: ++id, name, v: MUTATOR_VERSIONS[name], args }] },
    });
  const makeOutput = () => push('createDisplay', { id: 'D1', name: 'Kyrkkaffet', code, kind: 'public' });

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    for (const s of open.splice(0)) s.end();
    await h?.close();
  });
  beforeEach(async () => {
    for (const s of open.splice(0)) s.end();
    id = 0;
    org = `org-${crypto.randomUUID()}`;
    code = Array.from({ length: 7 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join('');
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
  });

  it('reaches the other sockets, at once and at the end of the window', async () => {
    await closing();
    const bos = await pokes(pokeProtocols(h, org, 'bo'));

    await push('createPresentation', { id: 'P', name: 'Söndag' });
    await waitFor(async () => bos.messages.length === 1, 5000);
    await push('createPresentation', { id: 'Q', name: 'Annandag' });
    await waitFor(async () => bos.messages.length === 2, 5000);

    expect(bos.messages.map((m) => (JSON.parse(m) as { type: string }).type)).toEqual(['poke', 'poke']);
  });

  it('leaves the push answered, and what follows it done: a new output is found by its code', async () => {
    await closing();

    const pushed = await makeOutput();
    const found = await api(h, 'GET', `/api/watch/${code}/exists`);

    expect([pushed.status, pushed.body.results, found.status]).toEqual([200, [], 200]);
  });
});
