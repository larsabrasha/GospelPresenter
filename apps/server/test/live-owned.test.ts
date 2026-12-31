// What a live socket keeps of the sessions its client reports (live-hub.ts), on every adapter: a bounded number, so the
// server can always close it, whatever was reported on it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { KioskRow, KioskStart, LiveServerMessage } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, pokeProtocols, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { QuietSocket } from './quiet-socket.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

/** Session ids of every length, the longest (two bytes a letter) first: together more than a socket has room for in any runtime. */
const manyIds = (): string[] => {
  const long = Array.from({ length: 200 }, (_, i) => `${i}-`.padEnd(100, 'ж'));
  const shorter = Array.from({ length: 99 }, (_, i) => 'y'.repeat(99 - i));
  return [...long, ...shorter];
};

describe.each(adapters)('%s adapter: a live socket many sessions were reported on', (adapterName) => {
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
  /** Reports `manyIds` on `s`, and waits until the server has dealt with them all. */
  async function reportMany(s: QuietSocket, over: Parameters<typeof ownState>[1] = {}) {
    for (const id of manyIds()) s.send({ type: 'own', state: ownState(id, over) });
    s.send({ type: 'ping' });
    // A kiosk may not ping: its refusal is an answer as well.
    await waitFor(async () => s.messages.some((m) => m.includes('"pong"') || m.includes('"forbidden"')), 20_000);
  }
  async function kiosk(): Promise<{ id: string; token: string }> {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    return { id: c.body.kiosk.id, token: a.token };
  }

  beforeAll(async () => {
    h = await startAdapter(adapterName);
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
  });

  it('is closed as its user signs out, and passes no command on', async () => {
    const annas = await window('anna');
    const bos = await quiet(pokeProtocols(h, org, 'bo'));
    await reportMany(bos);
    annas.send({ type: 'own', state: ownState('S1') });
    await annas.sessions((s) => s.some((x) => x.id === 'S1'));

    await api(h, 'POST', '/api/auth/signout', { user: 'bo', org });
    const code = await bos.closed();
    bos.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 2, black: false } });
    const cia = await setRole(h, 'cia', org, 'user').then(() => window('cia'));
    cia.send({ type: 'set', sessionId: 'S1', change: { itemId: 'I1', partIndex: 9, black: false } });
    await waitFor(async () => annas.messages.some((m) => m.type === 'command' && m.change.partIndex === 9), 5000);

    expect([code, annas.messages.flatMap((m) => (m.type === 'command' ? [m.change.partIndex] : []))]).toEqual([4401, [9]]);
  }, 40_000);

  it('is closed as its kiosk is disconnected, and so is the kiosk’s poke socket', async () => {
    const k = await kiosk();
    const live = await quiet(socketProtocols({ token: k.token }));
    const poke = await quiet(socketProtocols({ token: k.token }), '/api/sync/poke?clientId=K');
    await reportMany(live);

    await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'anna', org });

    expect(await Promise.all([live.closed(), poke.closed()])).toEqual([4401, 4401]);
  }, 40_000);

  it('does not keep its organisation from being deleted', async () => {
    const su = await setRole(h, 'su', `org-${crypto.randomUUID()}`, 'superAdmin');
    const bos = await quiet(pokeProtocols(h, org, 'bo'));
    await reportMany(bos);

    const gone = await api(h, 'DELETE', `/api/orgs/${org}`, { token: su });

    expect(gone.status).toBe(200);
  }, 40_000);

  it('owns 16 at most: one more is refused, and starts no session', async () => {
    const annas = await window('anna');
    for (let i = 1; i <= 16; i++) annas.send({ type: 'own', state: ownState(`S${i}`) });
    await annas.sessions((s) => s.length === 16);

    annas.send({ type: 'own', state: ownState('S17') });
    const refused = await annas.error();
    const seen = (await window('bo')).messages[0] as Extract<LiveServerMessage, { type: 'sessions' }>;

    expect([refused, seen.sessions.length, seen.sessions.some((s) => s.id === 'S17')]).toEqual(['invalid-message', 16, false]);
  });

  it('goes on reporting the ones it owns when it owns as many as it may', async () => {
    const annas = await window('anna');
    for (let i = 1; i <= 16; i++) annas.send({ type: 'own', state: ownState(`S${i}`) });
    await annas.sessions((s) => s.length === 16);

    annas.send({ type: 'own', state: ownState('S16', { presentationName: 'Annandag' }) });

    expect((await annas.sessions()).find((s) => s.id === 'S16')?.presentationName).toBe('Annandag');
  });

  it('may present any number of times, one after another', async () => {
    const annas = await window('anna');
    for (let i = 1; i <= 40; i++) {
      annas.send({ type: 'own', state: ownState(`S${i}`) });
      annas.send({ type: 'end', sessionId: `S${i}` });
    }

    annas.send({ type: 'own', state: ownState('last') });

    expect((await annas.sessions((s) => s.some((x) => x.id === 'last'))).map((s) => s.id)).toEqual(['last']);
  });
});
