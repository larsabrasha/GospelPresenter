// A live socket the server has closed (live-session.ts), on every adapter: nothing that still comes on it is taken, also
// while the other end has not answered the close, and what it presented is without its owner from then on (LIVE-R50).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

describe.each(adapters)('%s adapter: a presenting window whose socket the server closes', (adapterName) => {
  let h: Harness;
  let org: string;
  const lines: Record<string, unknown>[] = [];
  const open: { close(): void }[] = [];

  const kept = <T extends { close(): void }>(w: T) => (open.push(w), w);
  const window = async (token: string) => kept(await Window.openWith(h, socketProtocols({ token })));
  async function quiet(token: string): Promise<QuietSocket> {
    const s = await QuietSocket.open(h, '/api/live/socket', socketProtocols({ token }));
    kept({ close: () => s.end() });
    return s;
  }
  type Sessions = Extract<LiveServerMessage, { type: 'sessions' }>['sessions'];
  /** The newest sessions list `w` got. */
  const list = (w: Window): Sessions => w.messages.findLast((m): m is Extract<LiveServerMessage, { type: 'sessions' }> => m.type === 'sessions')!.sessions;
  /** Waits until `w` sees whether the owner of `id` is there. */
  const seesOnline = (w: Window, id: string, online: boolean) => waitFor(async () => list(w).some((s) => s.id === id && s.ownerOnline === online), 5000);
  const signOut = (token: string) => api(h, 'POST', '/api/auth/signout', { token });
  const about = (event: string) => lines.filter((l) => l.event === event && l.orgId === org).length;
  let anna: Window;
  let bo: string;

  beforeAll(async () => {
    h = await startAdapter(adapterName, { log: (e) => lines.push(e) });
  }, 60_000);
  afterAll(async () => {
    for (const w of open.splice(0)) w.close();
    await h?.close();
  });
  beforeEach(async () => {
    for (const w of open.splice(0)) w.close();
    org = `org-${crypto.randomUUID()}`;
    bo = await setRole(h, 'bo', org, 'admin');
    anna = await window(await setRole(h, 'anna', org, 'admin'));
  });

  it('freezes its session at once, for anyone to end, before the other end has answered (LIVE-R50)', async () => {
    const bos = await quiet(bo);
    bos.send({ type: 'own', state: ownState('S1') });
    await seesOnline(anna, 'S1', true);

    await signOut(bo);
    await seesOnline(anna, 'S1', false);
    anna.send({ type: 'end', sessionId: 'S1' });

    expect(await anna.sessions((s) => s.length === 0)).toEqual([]);
  });

  it('is counted as gone once, also when its connection ends later', async () => {
    const id = crypto.randomUUID();
    const bos = await quiet(bo);
    bos.send({ type: 'own', state: ownState(id) });
    await seesOnline(anna, id, true);
    await signOut(bo);
    await seesOnline(anna, id, false);
    const heard = anna.messages.length;

    bos.end();
    // Anna's own ping after the connection's end is answered; nothing else was said.
    await api(h, 'GET', '/api/auth/state');
    anna.send({ type: 'ping' });
    await anna.next((m) => m.type === 'pong');

    expect([anna.messages.slice(heard).map((m) => m.type), about('live-owner-lost')]).toEqual([['pong'], 1]);
  });

  it('freezes as before when it answers the close, with the close’s code in the log', async () => {
    const id = crypto.randomUUID();
    const bos = await window(bo);
    bos.send({ type: 'own', state: ownState(id) });
    await seesOnline(anna, id, true);

    await signOut(bo);
    await seesOnline(anna, id, false);
    await waitFor(async () => about('live-owner-lost') > 0, 5000);

    expect(lines.filter((l) => l.orgId === org)).toEqual([{ event: 'live-owner-lost', orgId: org, sessionId: id, kiosk: false, closeCode: 4401 }]);
  });

  it('leaves the session of the user’s other window as it was', async () => {
    const other = await window(await setRole(h, 'bo', org, 'admin'));
    const bos = await quiet(bo);
    bos.send({ type: 'own', state: ownState('S1') });
    other.send({ type: 'own', state: ownState('S2') });
    await seesOnline(anna, 'S1', true);
    await seesOnline(anna, 'S2', true);

    await signOut(bo);
    await seesOnline(anna, 'S1', false);
    const heard = other.next((m) => m.type === 'command');
    anna.send({ type: 'set', sessionId: 'S2', change: { itemId: 'I1', partIndex: 3, black: false } });

    expect([await heard, list(anna).find((s) => s.id === 'S2')!.ownerOnline]).toEqual([{ type: 'command', sessionId: 'S2', change: { itemId: 'I1', partIndex: 3, black: false } }, true]);
  });

  it('never freezes a session another window of the user has gone on with', async () => {
    const bos = await quiet(bo);
    bos.send({ type: 'own', state: ownState('S1') });
    await seesOnline(anna, 'S1', true);
    const again = await window(await setRole(h, 'bo', org, 'admin'));
    again.send({ type: 'own', state: ownState('S1', { presentationName: 'Annandag' }) });
    await waitFor(async () => list(anna)[0]?.presentationName === 'Annandag', 5000);
    const from = anna.messages.length;

    await signOut(bo);
    await bos.closed();
    bos.end();
    again.send({ type: 'own', state: ownState('S1', { presentationName: 'Trettondagen' }) });
    await waitFor(async () => list(anna)[0]?.presentationName === 'Trettondagen', 5000);

    const online = anna.messages.slice(from).flatMap((m) => (m.type === 'sessions' ? m.sessions.map((s) => s.ownerOnline) : []));
    expect([online.includes(false), about('live-owner-lost')]).toEqual([false, 0]);
  });

  it('goes on once its user has signed in again, also while the old connection is still there, and after it ends', async () => {
    const bos = await quiet(bo);
    bos.send({ type: 'own', state: ownState('S1') });
    await seesOnline(anna, 'S1', true);
    await signOut(bo);
    await seesOnline(anna, 'S1', false);

    const again = await window(await setRole(h, 'bo', org, 'admin'));
    again.send({ type: 'own', state: ownState('S1') });
    await seesOnline(anna, 'S1', true);
    bos.end();
    await api(h, 'GET', '/api/auth/state');
    const heard = again.next((m) => m.type === 'command');
    anna.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 4, black: false } });

    expect([await heard, list(anna).map((s) => s.ownerOnline)]).toEqual([{ type: 'command', sessionId: 'S1', change: { itemId: 'I1', partIndex: 4, black: false } }, [true]]);
  });

  it('a presenting kiosk that is disconnected freezes, and a member may end what it showed', async () => {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    const kiosk = await quiet(a.token);
    kiosk.send({ type: 'own', state: ownState('KS') });
    await seesOnline(anna, 'KS', true);

    await api(h, 'DELETE', `/api/kiosks/${c.body.kiosk.id}`, { user: 'anna', org });
    await seesOnline(anna, 'KS', false);
    anna.send({ type: 'end', sessionId: 'KS' });

    expect(await anna.sessions((s) => s.length === 0)).toEqual([]);
  });
});

describe.each(adapters)('%s adapter: a server started again after it closed a presenting window’s socket', (adapterName) => {
  it('has the session frozen, and the user signed in again goes on with it', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'gp-closing-'));
    const org = `org-${crypto.randomUUID()}`;
    let h = await startAdapter(adapterName, { dataDir });
    const anna = await setRole(h, 'anna', org, 'admin');
    const old = await setRole(h, 'bo', org, 'admin');
    const bo = await setRole(h, 'bo', org, 'admin');
    const bos = await QuietSocket.open(h, '/api/live/socket', socketProtocols({ token: old }));
    bos.send({ type: 'own', state: ownState('S1') });
    await waitFor(async () => bos.messages.some((m) => m.includes('"S1"')), 5000);
    await api(h, 'POST', '/api/auth/signout', { token: old });
    await bos.closed();

    await h.close();
    h = await startAdapter(adapterName, { dataDir });
    const annas = await Window.openWith(h, socketProtocols({ token: anna }));
    const first = annas.messages[0] as Extract<LiveServerMessage, { type: 'sessions' }>;
    const again = await Window.openWith(h, socketProtocols({ token: bo }));
    again.send({ type: 'own', state: ownState('S1') });
    const back = await annas.sessions((s) => s[0]?.ownerOnline === true);

    expect([first.sessions.map((s) => [s.id, s.ownerOnline]), back.map((s) => s.id)]).toEqual([[['S1', false]], ['S1']]);
    for (const w of [annas, again]) w.close();
    bos.end();
    await h.close();
    rmSync(dataDir, { recursive: true, force: true });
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
