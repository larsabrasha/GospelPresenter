// Kiosks against every server adapter (spec 01 "Kiosk", AUTH-R20–R22, PERM-R11; docs/kiosk.md): a kiosk asks for a
// code, an Admin adds it, the kiosk collects its token once, and the token reads what presenting needs and nothing
// else. The rules that need a clock or many rows are in the second part, on the auth routes in this process.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_LIMITS, KIOSK_LIMITS, MUTATOR_VERSIONS, PROTOCOL_VERSION, SCHEMA_VERSION, type KioskMe, type KioskRow, type KioskStart } from '@gp/core';
import { api, serverDump, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { authRoutes } from '../src/auth/index.ts';
import { Accounts, migrateGlobal, THROTTLE } from '../src/global/index.ts';
import { nodeGlobalSql, openSqlite } from '../src/node.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

type Waiting = Extract<KioskStart, { code: string }>;
type Added = Extract<KioskStart, { token: string }>;
const pull = (clientId: string) => ({ protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId, cookie: null, lastMutationId: 0 });
const push = (clientId: string, id: number, name: keyof typeof MUTATOR_VERSIONS, args: unknown) => ({
  protocol: PROTOCOL_VERSION,
  schemaVersion: SCHEMA_VERSION,
  clientId,
  mutations: [{ id, name, v: MUTATOR_VERSIONS[name], args }],
});
const shown = { songId: 'S1', songName: 'Amazing Grace', ccli: '12345', presentationId: 'P1', presentationName: 'Gudstjänst', date: '2026-12-20' };

describe.each(adapters)('%s adapter: kiosks', (adapterName) => {
  let h: Harness;
  let org: string;
  const start = (id?: string) => api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: id ? { id } : {} });
  const claim = (body: object, user = 'anna') => api<{ kiosk?: KioskRow; error?: string }>(h, 'POST', '/api/kiosks/claim', { user, org, body });
  /** A kiosk added as "Kyrksal": its token, collected on its next ask. */
  async function added(): Promise<{ token: string; id: string }> {
    const w = (await start()).body as Waiting;
    const c = await claim({ code: w.code, name: 'Kyrksal' });
    const a = (await start(w.id)).body as Added;
    return { token: a.token, id: c.body.kiosk!.id };
  }

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });
  beforeEach(async () => {
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
  });

  it('AUTH-R20: a kiosk without a token gets an id, six digits and a QR token to show, good for 10 minutes', async () => {
    const before = Date.now();

    const r = await start();

    const w = r.body as Waiting;
    expect(r.status).toBe(200);
    expect(w.code).toMatch(/^\d{6}$/);
    expect(w.qr).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(w.expiresAt - before).toBeGreaterThanOrEqual(KIOSK_LIMITS.codeMs - 5000);
  });

  it('AUTH-R20: a kiosk that asks again with its id keeps its code while it is good', async () => {
    const w = (await start()).body as Waiting;

    const again = (await start(w.id)).body as Waiting;

    expect(again).toEqual(w);
  });

  it('AUTH-A19: an Admin adds the kiosk by its code, and its next ask collects its token, the name and the organisation', async () => {
    const w = (await start()).body as Waiting;

    const c = await claim({ code: w.code, name: 'Kyrksal' });
    const a = (await start(w.id)).body as Added;

    expect(c.status).toBe(200);
    expect(c.body.kiosk!.name).toBe('Kyrksal');
    expect(a.token.startsWith('gpkt_')).toBe(true);
    expect(a.name).toBe('Kyrksal');
  });

  it('AUTH-R20: an Admin adds the kiosk by its QR token too', async () => {
    const w = (await start()).body as Waiting;

    const c = await claim({ qr: w.qr, name: 'Entré' });

    expect(c.status).toBe(200);
    expect(((await start(w.id)).body as Added).name).toBe('Entré');
  });

  it('AUTH-R20: a code is single use: a second claim of it is refused', async () => {
    const w = (await start()).body as Waiting;
    await claim({ code: w.code, name: 'Kyrksal' });

    const second = await claim({ code: w.code, name: 'Kyrksal 2' });

    expect(second).toEqual({ status: 400, body: { error: 'pair-code-invalid' } });
  });

  it('AUTH-R20: the token is handed out once: the next ask under the same id gets a new code, not the token', async () => {
    const w = (await start()).body as Waiting;
    await claim({ code: w.code, name: 'Kyrksal' });
    await start(w.id);

    const again = (await start(w.id)).body as Partial<Added & Waiting>;

    expect(again.token).toBeUndefined();
    expect(again.code).toMatch(/^\d{6}$/);
  });

  it('AUTH-A20: a User who is not an Admin cannot add a kiosk, and nothing is added', async () => {
    const w = (await start()).body as Waiting;

    const r = await claim({ code: w.code, name: 'Kyrksal' }, 'bo');

    expect(r).toEqual({ status: 403, body: { error: 'forbidden' } });
    expect(((await start(w.id)).body as Waiting).code).toBe(w.code);
  });

  it('AUTH-R22: Fasta utgångar lists the kiosk with its name and the Admin who added it', async () => {
    await added();

    const r = await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org });

    expect(r.body.map((k) => ({ name: k.name, createdBy: k.createdBy }))).toEqual([{ name: 'Kyrksal', createdBy: expect.any(String) }]);
  });

  it('AUTH-R22: an Admin renames a kiosk, and the kiosk learns its new name', async () => {
    const k = await added();

    await api(h, 'PATCH', `/api/kiosks/${k.id}`, { user: 'anna', org, body: { name: 'Stora salen' } });

    expect((await api<KioskMe>(h, 'GET', '/api/kiosk/me', { token: k.token })).body.name).toBe('Stora salen');
  });

  it('LIVE-R64: a kiosk starts with no room, for members only', async () => {
    await added();

    const r = await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org });

    expect(r.body.map((k) => k.roomId)).toEqual([null]);
  });

  it('LIVE-R64: an Admin sets the kiosk\'s room under Lokal, and takes it away again', async () => {
    const k = await added();

    const set = await api(h, 'PUT', `/api/kiosks/${k.id}/room`, { user: 'anna', org, body: { roomId: 'R1' } });
    const listed = (await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org })).body.map((x) => x.roomId);
    await api(h, 'PUT', `/api/kiosks/${k.id}/room`, { user: 'anna', org, body: { roomId: null } });
    const after = (await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org })).body.map((x) => x.roomId);

    expect([set.status, listed, after]).toEqual([200, ['R1'], [null]]);
  });

  it("LIVE-R64: a User, or another organisation's Admin, cannot set the kiosk's room", async () => {
    const k = await added();
    const other = `org-${crypto.randomUUID()}`;
    await setRole(h, 'eve', other, 'admin');

    const byUser = await api(h, 'PUT', `/api/kiosks/${k.id}/room`, { user: 'bo', org, body: { roomId: 'R1' } });
    const byOther = await api(h, 'PUT', `/api/kiosks/${k.id}/room`, { user: 'eve', org: other, body: { roomId: 'R1' } });

    expect([byUser.status, byOther.status]).toEqual([403, 404]);
    expect((await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org })).body.map((x) => x.roomId)).toEqual([null]);
  });

  it('AUTH-A21: Koppla från ends the token at once: the kiosk is gone from the list and its next request gets 401', async () => {
    const k = await added();

    const r = await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'anna', org });

    expect(r.status).toBe(200);
    expect((await api<KioskRow[]>(h, 'GET', '/api/kiosks', { user: 'anna', org })).body).toEqual([]);
    expect((await api(h, 'GET', '/api/kiosk/me', { token: k.token })).status).toBe(401);
    expect((await api(h, 'POST', '/api/sync/pull', { token: k.token, body: pull('k1') })).status).toBe(401);
  });

  it("AUTH-R22: another organisation's Admin can neither rename nor disconnect the kiosk", async () => {
    const k = await added();
    const other = `org-${crypto.randomUUID()}`;
    await setRole(h, 'eve', other, 'admin');

    const renamed = await api(h, 'PATCH', `/api/kiosks/${k.id}`, { user: 'eve', org: other, body: { name: 'Mine' } });
    const removed = await api(h, 'DELETE', `/api/kiosks/${k.id}`, { user: 'eve', org: other });

    expect([renamed.status, removed.status]).toEqual([404, 404]);
    expect((await api(h, 'GET', '/api/kiosk/me', { token: k.token })).status).toBe(200);
  });

  it('the kiosk asks who it is, and a person who asks the same gets 403', async () => {
    const k = await added();

    const me = await api<KioskMe>(h, 'GET', '/api/kiosk/me', { token: k.token });
    const person = await api(h, 'GET', '/api/kiosk/me', { user: 'anna', org });

    expect(me.body).toMatchObject({ id: k.id, name: 'Kyrksal', orgId: org });
    expect(person.status).toBe(403);
  });

  it("PERM-A3: a kiosk's token gets 403 from a person's API: the account, the users, the kiosks", async () => {
    const k = await added();

    const statuses = await Promise.all(['/api/auth/me', '/api/users', '/api/kiosks'].map(async (p) => (await api(h, 'GET', p, { token: k.token })).status));

    expect(statuses).toEqual([403, 403, 403]);
  });

  it("PERM-R11: a kiosk pulls the organisation's data", async () => {
    const k = await added();

    const r = await api<{ patch: unknown[] }>(h, 'POST', '/api/sync/pull', { token: k.token, body: pull('k1') });

    expect(r.status).toBe(200);
  });

  it("PERM-A3: a kiosk's push of a song is refused and changes nothing", async () => {
    const k = await added();

    const r = await api<{ results: { id: number; error: string }[] }>(h, 'POST', '/api/sync/push', { token: k.token, body: push('k1', 1, 'createSong', { id: 'S1', name: 'Mine' }) });

    expect(r.body.results).toEqual([{ id: 1, error: 'forbidden' }]);
    expect((await serverDump(h, org, 'anna')).tables.songs).toEqual([]);
  });

  it('PERM-A3: a kiosk records a song shown for the CCLI report while collection is on', async () => {
    const k = await added();
    await api(h, 'POST', '/api/sync/push', { user: 'anna', org, body: push('a1', 1, 'setCcliCollection', { on: true }) });

    const r = await api<{ results: unknown[] }>(h, 'POST', '/api/sync/push', { token: k.token, body: push('k1', 1, 'recordCcliUse', shown) });

    expect(r.body.results).toEqual([]);
    expect((await serverDump(h, org, 'anna')).tables.ccli_entries).toHaveLength(1);
  });

  it('PERM-R11: a kiosk cannot pair a temporary screen, which needs ManagePresentations', async () => {
    const k = await added();

    const r = await api(h, 'POST', '/api/live/screens/token', { token: k.token });

    expect(r.status).toBe(403);
  });
});

/** The auth routes on an in-memory global database, with an Admin of a fresh sign-in and one of a stale one. */
async function server() {
  const sql = nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'));
  await migrateGlobal(sql);
  const accounts = new Accounts(sql);
  const app = authRoutes({ accounts, setupToken: null, clientAddress: () => '10.0.0.1', google: null, passkeys: null });
  const setup = await accounts.members.setup({ name: 'Anna', orgName: 'Lilla Kyrkan' });
  if (setup === 'setup-done') throw new Error('setup');
  const admin = await accounts.members.createSession(setup.userId, setup.orgId, 'test');
  const stale = await accounts.members.createSession(setup.userId, setup.orgId, 'test', null, Date.now() - ACCOUNT_LIMITS.freshSignInMs - 60_000);
  const call = async <T = Record<string, unknown>>(method: string, path: string, body?: unknown, token: string | null = admin.token) => {
    const res = await app.request(path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as T };
  };
  const start = async () => (await call<Waiting>('POST', '/api/kiosk/start', {}, null)).body;
  return { accounts, sql, call, start, orgId: setup.orgId, stale: stale.token };
}

describe('kiosks: the rules on the auth routes', () => {
  it('AUTH-R20: adding a kiosk needs a sign-in from the last 10 minutes, as making an Admin does', async () => {
    const s = await server();
    const w = await s.start();

    const r = await s.call('POST', '/api/kiosks/claim', { code: w.code, name: 'Kyrksal' }, s.stale);

    expect(r).toEqual({ status: 403, body: { error: 'reauth-required' } });
  });

  it('AUTH-R20: a code that ran out cannot be claimed', async () => {
    const s = await server();
    const w = await s.start();
    await s.sql.run('UPDATE kiosk_codes SET expires_at = ?', [Date.now() - 1]);

    const r = await s.call('POST', '/api/kiosks/claim', { code: w.code, name: 'Kyrksal' });

    expect(r).toEqual({ status: 400, body: { error: 'pair-code-invalid' } });
  });

  it('spec 01 "Kiosk": an organisation has at most 20 kiosks; the 21st is refused and its code still waits', async () => {
    const s = await server();
    for (let i = 0; i < KIOSK_LIMITS.perOrg; i++) await s.call('POST', '/api/kiosks/claim', { code: (await s.start()).code, name: `K${i}` });
    const w = await s.start();

    const r = await s.call('POST', '/api/kiosks/claim', { code: w.code, name: 'One more' });

    expect(r).toEqual({ status: 409, body: { error: 'limit' } });
    expect((await s.sql.all('SELECT kiosk_id FROM kiosk_codes WHERE code = ?', [w.code]))[0]?.kiosk_id).toBeNull();
  });

  it('AUTH-R20: wrong codes count against the address and the user, and lock them out after 20', async () => {
    const s = await server();
    for (let i = 0; i < THROTTLE.address.free; i++) await s.call('POST', '/api/kiosks/claim', { code: '000000', name: 'Guess' });
    const w = await s.start();

    const r = await s.call('POST', '/api/kiosks/claim', { code: w.code, name: 'Kyrksal' });

    expect(r.status).toBe(429);
  });

  it('LIVE-R70: checking a kiosk\'s six digits says they are good and claims nothing', async () => {
    const s = await server();
    const w = await s.start();

    const r = await s.call('POST', '/api/kiosks/check', { code: w.code });

    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect((await s.sql.all('SELECT kiosk_id FROM kiosk_codes WHERE code = ?', [w.code]))[0]?.kiosk_id).toBeNull();
  });

  it('LIVE-R70: checking digits no kiosk shows says so, and counts as a wrong code', async () => {
    const s = await server();
    for (let i = 0; i < THROTTLE.address.free - 1; i++) await s.call('POST', '/api/kiosks/check', { code: '000000' });

    const wrong = await s.call('POST', '/api/kiosks/check', { code: '000000' });
    const locked = await s.call('POST', '/api/kiosks/check', { code: (await s.start()).code });

    expect(wrong).toEqual({ status: 400, body: { error: 'pair-code-invalid' } });
    expect(locked.status).toBe(429);
  });

  it('LIVE-R70: checking a code asks for a fresh sign-in, as the claim does', async () => {
    const s = await server();
    const w = await s.start();

    const r = await s.call('POST', '/api/kiosks/check', { code: w.code }, s.stale);

    expect(r).toEqual({ status: 403, body: { error: 'reauth-required' } });
  });

  it('LIVE-R70: checking a code when the organisation has its 20 kiosks says limit', async () => {
    const s = await server();
    for (let i = 0; i < KIOSK_LIMITS.perOrg; i++) await s.call('POST', '/api/kiosks/claim', { code: (await s.start()).code, name: `K${i}` });

    const r = await s.call('POST', '/api/kiosks/check', { code: (await s.start()).code });

    expect(r).toEqual({ status: 409, body: { error: 'limit' } });
  });

  it('AUTH-R20: handing out codes counts against the address, so one machine cannot fill the table', async () => {
    const s = await server();
    for (let i = 0; i < THROTTLE.screen.free; i++) await s.call('POST', '/api/kiosk/start', {}, null);

    const r = await s.call('POST', '/api/kiosk/start', {}, null);

    expect(r.status).toBe(429);
  });

  it('AUTH-R21: deleting the organisation deletes its kiosks, and their tokens stop', async () => {
    const s = await server();
    const other = (await s.accounts.members.createOrg('Andra kyrkan')) as string;
    const w = await s.start();
    await s.accounts.kiosks.claim({ code: w.code }, other, 'someone', 'Kyrksal');
    const token = (await s.call<Added>('POST', '/api/kiosk/start', { id: w.id }, null)).body.token;

    await s.accounts.members.deleteOrg(other);

    expect((await s.call('GET', '/api/kiosk/me', undefined, token)).status).toBe(401);
    expect(await s.sql.all('SELECT id FROM kiosks')).toEqual([]);
  });
});
