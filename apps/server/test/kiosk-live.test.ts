// A kiosk's live socket against every server adapter (spec 04, LIVE-R53 to R59; spec 01, AUTH-R21, AUTH-R22): the
// kiosk owns its session over its token, a member's phone opens a presentation on it, and the Admin's Koppla från and
// Starta om reach its socket. The hub's rules on a clock are in live-kiosk.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MUTATOR_VERSIONS, PROTOCOL_VERSION, SCHEMA_VERSION, type KioskRow, type KioskStart } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];
const CODE = 'abcdefghijklmnopqrstuv';
const free = (sessionId: string) => ownState(sessionId, { presentationId: null, presentationName: '', deviceName: 'Kyrksal', remote: false });

describe.each(adapters)("%s adapter: a kiosk's live socket", (adapterName) => {
  let h: Harness;
  let org: string;
  const open: Window[] = [];
  /** A kiosk added as "Kyrksal" by anna, its token collected. */
  async function added(): Promise<{ token: string; id: string }> {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    return { token: a.token, id: c.body.kiosk.id };
  }
  /** The kiosk's socket, reporting itself free as session KS. */
  async function kioskWindow(token: string): Promise<Window> {
    const w = await Window.openWith(h, socketProtocols({ token }));
    open.push(w);
    w.send({ type: 'own', state: free('KS') });
    return w;
  }
  async function member(user: string): Promise<Window> {
    const w = await Window.open(h, org, user);
    open.push(w);
    return w;
  }
  const closed = (w: Window) => new Promise<number>((resolve) => w.ws.addEventListener('close', (e) => resolve(e.code)));

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });
  beforeEach(async () => {
    for (const w of open.splice(0)) w.close();
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
  });

  it("LIVE-R53: a kiosk's token opens a live socket, and members see its session free, as the kiosk's", async () => {
    const k = await added();
    const phone = await member('bo');

    await kioskWindow(k.token);
    const [ks] = await phone.sessions((s) => s.some((x) => x.id === 'KS'));

    expect([ks!.presentationId, ks!.kiosk, ks!.deviceName, ks!.ownerOnline]).toEqual([null, k.id, 'Kyrksal', true]);
  });

  it("LIVE-R54: a free kiosk's hashed codes reach members with its session", async () => {
    const k = await added();
    const phone = await member('bo');
    const hash = 'a'.repeat(32);
    const kiosk = await kioskWindow(k.token);

    kiosk.send({ type: 'own', state: { ...free('KS'), codes: [hash] } });
    const [ks] = await phone.sessions((s) => s.some((x) => x.id === 'KS' && x.codes?.length === 1));

    expect(ks!.codes).toEqual([hash]);
  });

  it("LIVE-R54: a person's report keeps no codes", async () => {
    const owner = await member('anna');
    const phone = await member('bo');

    owner.send({ type: 'own', state: ownState('S1', { codes: ['a'.repeat(32)] }) });
    const [s1] = await phone.sessions((s) => s.some((x) => x.id === 'S1'));

    expect(s1!.codes).toBeUndefined();
  });

  it("spec 04 §12: a member reads a kiosk's name; another organisation's member gets 403", async () => {
    const k = await added();
    const elsewhere = `org-${crypto.randomUUID()}`;
    await setRole(h, 'cia', elsewhere, 'admin');

    const mine = await api<{ name: string }>(h, 'GET', `/api/kiosks/${k.id}`, { user: 'bo', org });
    const other = await api(h, 'GET', `/api/kiosks/${k.id}`, { user: 'cia', org: elsewhere });

    expect([mine.status, mine.body.name, other.status]).toEqual([200, 'Kyrksal', 403]);
  });

  it("spec 04 §12: a removed kiosk's name answers 404", async () => {
    const k = await added();
    await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'anna', org });

    const r = await api(h, 'GET', `/api/kiosks/${k.id}`, { user: 'bo', org });

    expect(r.status).toBe(404);
  });

  it("LIVE-R55: a member's open of the organisation's presentation reaches the kiosk", async () => {
    const k = await added();
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: [{ id: 1, name: 'createPresentation', v: MUTATOR_VERSIONS.createPresentation, args: { id: 'P', name: 'Söndag' } }] };
    await api(h, 'POST', '/api/sync/push', { user: 'bo', org, body });
    const phone = await member('bo');
    const kiosk = await kioskWindow(k.token);
    await phone.sessions((s) => s.some((x) => x.id === 'KS'));

    const heard = kiosk.next((m) => m.type === 'open-command');
    phone.send({ type: 'open', sessionId: 'KS', presentationId: 'P', code: CODE });

    expect(await heard).toEqual({ type: 'open-command', sessionId: 'KS', presentationId: 'P', code: CODE });
  });

  it("AUTH-R21: Koppla från closes the kiosk's open socket", async () => {
    const k = await added();
    const kiosk = await kioskWindow(k.token);
    const code = closed(kiosk);

    await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'anna', org });

    expect(await code).toBe(4401);
  });

  it("LIVE-R59: Starta om reaches the kiosk's socket", async () => {
    const k = await added();
    const kiosk = await kioskWindow(k.token);
    await kiosk.sessions((s) => s.some((x) => x.id === 'KS'));

    const heard = kiosk.next((m) => m.type === 'restart');
    const r = await api(h, 'POST', `/api/kiosks/${k.id}/restart`, { user: 'anna', org });

    expect([r.status, await heard]).toEqual([200, { type: 'restart' }]);
  });

  it("AUTH-R22: a User may not Starta om", async () => {
    const k = await added();

    const r = await api(h, 'POST', `/api/kiosks/${k.id}/restart`, { user: 'bo', org });

    expect(r.status).toBe(403);
  });

  it("AUTH-R22: another organisation's Admin may not Starta om the kiosk", async () => {
    const k = await added();
    const other = `org-${crypto.randomUUID()}`;
    await setRole(h, 'cia', other, 'admin');

    const r = await api(h, 'POST', `/api/kiosks/${k.id}/restart`, { user: 'cia', org: other });

    expect(r.status).toBe(404);
  });

  it('AUTH-R22: Starta om of a kiosk not connected is refused as kiosk-offline', async () => {
    const k = await added();

    const r = await api<{ error: string }>(h, 'POST', `/api/kiosks/${k.id}/restart`, { user: 'anna', org });

    expect([r.status, r.body.error]).toEqual([409, 'kiosk-offline']);
  });

  it("AUTH-R21: Koppla från closes the kiosk's poke socket too", async () => {
    const k = await added();
    const ws = new WebSocket(h.url.replace(/^http/, 'ws') + '/api/sync/poke?clientId=k1', socketProtocols({ token: k.token }));
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', () => reject(new Error('socket refused')));
    });
    const code = new Promise<number>((resolve) => ws.addEventListener('close', (e) => resolve(e.code)));

    await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'anna', org });

    expect(await code).toBe(4401);
  });
});
