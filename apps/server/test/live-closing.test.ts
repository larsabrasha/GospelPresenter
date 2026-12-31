// A live socket the server has closed (live-session.ts), on every adapter: nothing that still comes on it is taken, also
// while the other end has not answered the close.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { KioskRow, KioskStart, LiveServerMessage } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, pokeProtocols, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { QuietSocket } from './quiet-socket.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const setTo = (partIndex: number) => ({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex, black: false } });
/** The slides `owner` was told to show. */
const told = (owner: Window) => owner.messages.flatMap((m) => (m.type === 'command' ? [m.change.partIndex] : []));

describe.each(adapters)('%s adapter: a live socket the server has closed', (adapterName) => {
  let h: Harness;
  let org: string;
  const open: { close(): void }[] = [];

  async function window(user: string): Promise<Window> {
    const w = await Window.open(h, org, user);
    open.push(w);
    return w;
  }
  async function quiet(protocols: string[], path = '/api/live/socket'): Promise<QuietSocket> {
    const s = await QuietSocket.open(h, path, protocols);
    open.push({ close: () => s.end() });
    return s;
  }
  /** anna presents S1. */
  async function owner(): Promise<Window> {
    const w = await window('anna');
    w.send({ type: 'own', state: ownState('S1') });
    await w.sessions((s) => s.length === 1);
    return w;
  }
  /** The sessions the server has now, once all sent before is dealt with: cia's own command has reached the owner. */
  async function settled(annas: Window): Promise<string[]> {
    const cia = await window('cia');
    cia.send(setTo(9));
    await waitFor(async () => told(annas).includes(9), 5000);
    const m = (await window('cia')).messages.find((x): x is Extract<LiveServerMessage, { type: 'sessions' }> => x.type === 'sessions');
    return m!.sessions.map((s) => s.id);
  }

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
    await setRole(h, 'bo', org, 'admin');
    await setRole(h, 'cia', org, 'user');
  });

  /** What ends bo's session, one way each. */
  const endings: [string, () => Promise<unknown>][] = [
    ['signed out', () => api(h, 'POST', '/api/auth/signout', { user: 'bo', org })],
    ['removed from the organisation', () => api(h, 'DELETE', '/api/users/bo', { user: 'anna', org })],
    ['given another role', () => api(h, 'PATCH', '/api/users/bo', { user: 'anna', org, body: { role: 'user' } })],
    ['found gone by the timed check', () => api(h, 'POST', '/api/debug/membership', { body: { userId: 'bo', orgId: org, role: null } })],
  ];

  it.each(endings)('passes no command on once its user was %s', async (_, end) => {
    const annas = await owner();
    const bos = await quiet(pokeProtocols(h, org, 'bo'));
    await end();
    const code = await bos.closed();

    bos.send(setTo(2));
    await settled(annas);

    expect([code, told(annas)]).toEqual([4401, [9]]);
  });

  it.each(endings)('starts no session once its user was %s', async (_, end) => {
    const annas = await owner();
    const bos = await quiet(pokeProtocols(h, org, 'bo'));
    await end();
    await bos.closed();

    bos.send({ type: 'own', state: ownState('S2') });

    expect(await settled(annas)).toEqual(['S1']);
  });

  it('takes no report from a kiosk once it was disconnected', async () => {
    const annas = await owner();
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    const kiosk = await quiet(socketProtocols({ token: a.token }));
    await api(h, 'DELETE', `/api/kiosks/${c.body.kiosk.id}`, { user: 'anna', org });
    await kiosk.closed();

    kiosk.send({ type: 'own', state: ownState('KS', { presentationId: null, presentationName: '' }) });

    expect(await settled(annas)).toEqual(['S1']);
  });

  it('takes what a window sent just before it closed itself', async () => {
    const annas = await owner();
    const cia = await window('cia');

    annas.send({ type: 'end', sessionId: 'S1' });
    annas.close();

    expect(await cia.sessions((s) => s.length === 0)).toEqual([]);
  });
});

// Node ends the connection itself (`dropOrg`); an organisation's object closes the socket and waits for the answer.
describe.runIf(adapters.includes('workers'))('workers adapter: a live socket whose organisation was deleted', () => {
  let h: Harness;
  const events: unknown[] = [];
  beforeAll(async () => {
    h = await startAdapter('workers', { log: (e) => events.push(e.event) });
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('is not listened to: what it sends reaches no table that is gone', async () => {
    const [org, home] = [`org-${crypto.randomUUID()}`, `org-${crypto.randomUUID()}`];
    const su = await setRole(h, 'su', home, 'superAdmin');
    await setRole(h, 'bo', org, 'admin');
    const bos = await QuietSocket.open(h, '/api/live/socket', pokeProtocols(h, org, 'bo'));
    await api(h, 'DELETE', `/api/orgs/${org}`, { token: su });
    await bos.closed();

    bos.send({ type: 'own', state: ownState('S2') });
    // A line of its own, written after whatever the message led to.
    await api(h, 'GET', '/api/auth/state');
    await api(h, 'POST', '/api/client-errors', { token: su, body: { message: 'Error: other', stack: null, where: '/', version: null } });
    await waitFor(async () => events.includes('client-error'), 5000);

    expect(events).toEqual(['client-error']);
    bos.end();
  });
});
