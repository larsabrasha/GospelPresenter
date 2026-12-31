// A poke socket's client names itself, and its name says nothing of what the socket is, on every adapter: also under a
// name the server uses for its own, live sockets are checked and closed, and everyone else's go on, as with any other.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MUTATOR_VERSIONS, PROTOCOL_VERSION, SCHEMA_VERSION, type KioskRow, type KioskStart } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, pokeProtocols, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { QuietSocket } from './quiet-socket.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];
const names = ['live', 'viewer', 'poke', 'kiosk'];

const setTo = (partIndex: number) => ({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex, black: false } });
/** The slides `owner` was told to show. */
const told = (owner: Window) => owner.messages.flatMap((m) => (m.type === 'command' ? [m.change.partIndex] : []));

describe.each(adapters)('%s adapter: a poke socket named as the server’s own', (adapterName) => {
  let h: Harness;
  let org: string;
  const open: { close(): void }[] = [];

  async function window(user: string): Promise<Window> {
    const w = await Window.open(h, org, user);
    open.push(w);
    return w;
  }
  async function quiet(path: string, protocols: string[]): Promise<QuietSocket> {
    const s = await QuietSocket.open(h, path, protocols);
    open.push({ close: () => s.end() });
    return s;
  }
  const pokes = (name: string, protocols: string[]) => quiet(`/api/sync/poke?clientId=${name}`, protocols);
  /** anna presents S1. */
  async function owner(): Promise<Window> {
    const w = await window('anna');
    w.send({ type: 'own', state: ownState('S1') });
    await w.sessions((s) => s.length === 1);
    return w;
  }
  /** A change made by `clientId`, one of anna's. */
  const push = (clientId: string, id: string) =>
    api(h, 'POST', '/api/sync/push', {
      user: 'anna',
      org,
      body: { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId, mutations: [{ id: 1, name: 'createPresentation', v: MUTATOR_VERSIONS.createPresentation, args: { id, name: 'Söndag' } }] },
    });

  beforeAll(async () => {
    h = await startAdapter(adapterName, { liveSessionCheckMs: 1000 });
  }, 60_000);
  afterAll(async () => {
    for (const w of open.splice(0)) w.close();
    await h?.close();
  });
  beforeEach(async () => {
    for (const w of open.splice(0)) w.close();
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
    await setRole(h, 'cia', org, 'user');
  });

  it.each(names)('%s: its user removed, their live socket is closed at once and passes no command on', async (name) => {
    const annas = await owner();
    const bos = await quiet('/api/live/socket', pokeProtocols(h, org, 'bo'));
    await pokes(name, pokeProtocols(h, org, 'bo'));

    await api(h, 'DELETE', '/api/users/bo', { user: 'anna', org });
    const code = await bos.closed();
    bos.send(setTo(2));
    (await window('cia')).send(setTo(9));
    await waitFor(async () => told(annas).includes(9), 5000);

    expect([code, told(annas)]).toEqual([4401, [9]]);
  });

  it.each(names)('%s: the timed check goes on, and closes a live socket whose session is gone', async (name) => {
    const bos = await quiet('/api/live/socket', pokeProtocols(h, org, 'bo'));
    await pokes(name, pokeProtocols(h, org, 'cia'));
    await new Promise((r) => setTimeout(r, 1500)); // past the first check, which was set before the poke socket opened

    await api(h, 'POST', '/api/debug/membership', { body: { userId: 'bo', orgId: org, role: null } });

    expect(await bos.closed()).toBe(4401);
  });

  it.each(names)('%s: others open live sockets, present and control as before', async (name) => {
    await pokes(name, pokeProtocols(h, org, 'bo'));

    const annas = await owner();
    (await window('cia')).send(setTo(3));
    await waitFor(async () => told(annas).length > 0, 5000);

    expect(told(annas)).toEqual([3]);
  });

  it.each(names)('%s: hears of others’ changes, and not of its own client’s', async (name) => {
    const own = await pokes(name, pokeProtocols(h, org, 'anna'));
    const other = await pokes('another', pokeProtocols(h, org, 'bo'));

    await push(name, 'P');
    await waitFor(async () => other.messages.length === 1, 5000);
    await push('third', 'Q');
    await waitFor(async () => other.messages.length === 2 && own.messages.length > 0, 5000);

    expect(own.messages).toEqual([other.messages[1]]);
  });

  it.each([...names, 'its own id'])('%s: a kiosk’s is closed with its live one as it is disconnected (AUTH-R21)', async (name) => {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    const id = c.body.kiosk.id;
    const live = await quiet('/api/live/socket', socketProtocols({ token: a.token }));
    const poke = await pokes(name === 'its own id' ? id : name, socketProtocols({ token: a.token }));

    await api(h, 'DELETE', `/api/kiosks/${id}`, { user: 'anna', org });

    expect(await Promise.all([live.closed(), poke.closed()])).toEqual([4401, 4401]);
  });
});
