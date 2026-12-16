// A guest at a kiosk against every server adapter (spec 04 §13, LIVE-R63 to R68; spec 01 AUTH-R23, PERM-R12): a phone
// with no account comes in by the free kiosk's QR code or by the digits on its screen, presents what is planned in the
// kiosk's room now, and gets that presentation's rows and nothing else.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, SCHEMA_VERSION, type GuestEntry, type GuestKiosk, type KioskRow, type KioskStart, type LiveServerMessage, type PullResponse } from '@gp/core';
import { socketProtocols } from '@gp/sync/client';
import { api, device, setRole, startAdapter, type AdapterName, type Device, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];
const CODE = 'abcdefghijklmnopqrstuv';
const DIGITS = '123456';
const codeHash = (code: string) => createHash('sha256').update(code).digest('hex').slice(0, 32);
const free = { presentationId: null, presentationName: '', deviceName: 'Kyrksal', remote: false, codes: [codeHash(CODE)], digits: [DIGITS] };

/** The church's wall clock (Europe/Stockholm, the default zone) `ms` from now: an event's date and time. */
function wall(ms: number): { date: string; time: string } {
  const p = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(Date.now() + ms)
    .reduce<Record<string, string>>((o, x) => ({ ...o, [x.type]: x.value }), {});
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

describe.each(adapters)('%s adapter: a guest at a kiosk', (adapterName) => {
  let h: Harness;
  let org: string;
  let anna: Device;
  let kioskId: string;
  const open: Window[] = [];

  /** A kiosk added as "Kyrksal" in room R, its token collected, its socket reporting itself free as session KS. */
  async function kiosk(): Promise<Window> {
    const w = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
    const c = await api<{ kiosk: KioskRow }>(h, 'POST', '/api/kiosks/claim', { user: 'anna', org, body: { code: w.code, name: 'Kyrksal' } });
    const a = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: w.id } })).body as Extract<KioskStart, { token: string }>;
    kioskId = c.body.kiosk.id;
    await api(h, 'PUT', `/api/kiosks/${kioskId}/room`, { user: 'anna', org, body: { roomId: 'R' } });
    const k = await Window.openWith(h, socketProtocols({ token: a.token }));
    open.push(k);
    k.send({ type: 'own', state: ownState('KS', free) });
    await k.sessions((s) => s.some((x) => x.id === 'KS'));
    return k;
  }
  const post = <T>(path: string, body: unknown = {}) => api<T>(h, 'POST', `/api/guest/${kioskId}${path}`, { body });
  const pull = (token: string) =>
    api<PullResponse>(h, 'POST', '/api/sync/pull', { token, body: { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: 'guest-phone', cookie: null } });
  /** Whether a socket at `path` opens with `token`. */
  const socketOpens = (path: string, token: string) =>
    new Promise<boolean>((resolve) => {
      const ws = new WebSocket(h.url.replace(/^http/, 'ws') + path, socketProtocols({ token }));
      ws.addEventListener('open', () => {
        ws.close();
        resolve(true);
      });
      ws.addEventListener('error', () => resolve(false));
    });
  /** A guest let in by the free kiosk's QR code. */
  const byQr = async () => (await post<GuestEntry>('/open', { code: CODE, presentationId: 'P' })).body;
  /** The kiosk shows P, opened while it was planned here (LIVE-R64). */
  const presentP = (k: Window) => k.send({ type: 'own', state: ownState('KS', { ...free, presentationId: 'P', presentationName: 'Söndag', codes: [], digits: [] }) });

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
    anna = await device(h, org, 'anna', 'admin');
    const now = wall(-30 * 60_000);
    await anna.client.mutate('createRoom', { id: 'R', name: 'Kyrksal', at: 1 });
    await anna.client.mutate('createPresentation', { id: 'P', name: 'Söndag' });
    await anna.client.mutate('createPresentation', { id: 'Q', name: 'Annat' });
    await anna.client.mutate('createEvent', { id: 'E', title: 'Gudstjänst', date: now.date, time: now.time, at: 1 });
    await anna.client.mutate('linkEventPresentation', { eventId: 'E', presentationId: 'P', at: 1 });
    await anna.client.mutate('setEventRooms', { eventId: 'E', roomIds: ['R'], at: 1 });
    await anna.client.mutate('setGuestControl', { on: true });
    await anna.client.sync();
  });

  it('LIVE-R63: a kiosk is for members only while Styrning utan konto is off', async () => {
    await kiosk();
    await anna.client.mutate('setGuestControl', { on: false });
    await anna.client.sync();

    const r = await api<GuestKiosk>(h, 'GET', `/api/guest/${kioskId}`);

    expect(r.body).toEqual({ state: 'off' });
  });

  it("LIVE-R64: a free kiosk's guest page names what is planned in its room now", async () => {
    await kiosk();

    const r = await api<GuestKiosk>(h, 'GET', `/api/guest/${kioskId}`);

    expect(r.body).toMatchObject({ state: 'free', name: 'Kyrksal', planned: { presentationId: 'P', title: 'Gudstjänst' } });
  });

  it('LIVE-R65: the free kiosk\'s QR code opens the planned presentation, and the kiosk is told to open it', async () => {
    const k = await kiosk();

    const told = k.next((m) => m.type === 'open-command');
    const entry = await byQr();

    expect([entry.presentationId, await told]).toEqual(['P', { type: 'open-command', sessionId: 'KS', presentationId: 'P', code: CODE }]);
  });

  it('LIVE-R65: a guest may open nothing but what is planned here now', async () => {
    await kiosk();

    const r = await post('/open', { code: CODE, presentationId: 'Q' });

    expect([r.status, r.body]).toEqual([409, { error: 'nothing-planned' }]);
  });

  it('LIVE-R65: a code the kiosk does not show is refused, and the kiosk hears nothing', async () => {
    const k = await kiosk();

    const r = await post('/open', { code: 'zzzzzzzzzzzzzzzzzzzzzz', presentationId: 'P' });

    expect([r.status, k.messages.some((m) => m.type === 'open-command')]).toEqual([400, false]);
  });

  it("PERM-R12: a guest's pull holds its presentation and not the organisation's others", async () => {
    await kiosk();
    const { token } = await byQr();

    const r = await pull(token);
    const presentations = r.body.patch.flatMap((p) => (p.op === 'put' && p.tbl === 'presentations' ? [p.row.id] : []));

    expect([r.status, presentations]).toEqual([200, ['P']]);
  });

  it("PERM-R12: a guest's token is refused on a push", async () => {
    await kiosk();
    const { token } = await byQr();

    const r = await api(h, 'POST', '/api/sync/push', { token, body: { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: 'g', mutations: [] } });

    expect(r.status).toBe(403);
  });

  it("LIVE-R68: a guest's socket sees only its kiosk's session, and its command reaches the kiosk", async () => {
    const k = await kiosk();
    const { token } = await byQr();
    const phone = await Window.openWith(h, socketProtocols({ token }));
    open.push(phone);

    presentP(k);
    const seen = await phone.sessions((s) => s.some((x) => x.presentationId === 'P'));
    phone.send({ type: 'set', sessionId: 'KS', change: { itemId: null, partIndex: 0, black: true } });
    const command = await k.next((m) => m.type === 'command');

    expect([seen.map((s) => s.id), command]).toEqual([['KS'], { type: 'command', sessionId: 'KS', change: { itemId: null, partIndex: 0, black: true } }]);
  });

  it('LIVE-R68: a guest cannot have the kiosk open another presentation', async () => {
    const k = await kiosk();
    const { token } = await byQr();
    presentP(k);
    const phone = await Window.openWith(h, socketProtocols({ token }));
    open.push(phone);

    phone.send({ type: 'open', sessionId: 'KS', presentationId: 'Q', code: CODE });

    expect(await phone.error()).toBe('forbidden');
  });

  it("LIVE-R66: the six digits under a free kiosk's QR code let a guest in", async () => {
    await kiosk();

    const r = await post<GuestEntry>('/claim', { digits: DIGITS });

    expect([r.status, r.body.presentationId]).toEqual([200, 'P']);
  });

  it('LIVE-R66: a presenting kiosk shows digits when asked, and they take it over from the guest before', async () => {
    const k = await kiosk();
    const first = await byQr();
    presentP(k);
    await k.sessions((s) => s.some((x) => x.presentationId === 'P'));

    const asked = k.next((m) => m.type === 'take-digits');
    await post('/digits');
    const shown = (await asked) as Extract<LiveServerMessage, { type: 'take-digits' }>;
    const second = await post<GuestEntry>('/claim', { digits: shown.digits! });

    expect([second.status, (await pull(second.body.token)).status, (await pull(first.token)).status]).toEqual([200, 200, 401]);
  });

  it('LIVE-R66: five wrong digits from one address stop it for a minute', async () => {
    await kiosk();
    for (let i = 0; i < 4; i++) await post('/claim', { digits: '000000' });

    const fifth = await post('/claim', { digits: '000000' });
    const right = await post('/claim', { digits: DIGITS });

    expect([fifth.status, right.status]).toEqual([429, 429]);
  });

  it("AUTH-R23: a guest's token ends when Styrning utan konto is turned off", async () => {
    await kiosk();
    const { token } = await byQr();

    await anna.client.mutate('setGuestControl', { on: false });
    await anna.client.sync();

    expect((await pull(token)).status).toBe(401);
  });

  it("AUTH-R23: a guest's sockets open with a token the kiosk gave, never with a made-up one that names the kiosk", async () => {
    await kiosk();
    const { token } = await byQr();
    // The kiosk's id is on its QR codes, the printed one too: only the 43 characters after it are secret.
    const madeUp = `gpgt_${kioskId}.${'A'.repeat(43)}`;

    const opens = await Promise.all(
      ['/api/sync/poke?clientId=x', '/api/live/socket'].flatMap((path) => [socketOpens(path, token), socketOpens(path, madeUp)]),
    );

    expect(opens).toEqual([true, false, true, false]);
  });

  it('PERM-R12: a guest fetches no blob its presentation does not name', async () => {
    await kiosk();
    const { token } = await byQr();

    const r = await api(h, 'GET', `/api/media/${'a'.repeat(64)}`, { token });

    expect(r.status).toBe(403);
  });
});
