// One's own sessions (D23, docs/sign-in-and-pairing.md): Inloggade enheter under Mina inställningar lists the devices
// signed in as the caller, one per sign-in, and signs one out. Over HTTP on every server adapter; the order, the idle
// limit, organisation switches, superadminläge and pairing against a fake clock. A paired caller: host-auth.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCOUNT_LIMITS, type OwnSessions } from '@gp/core';
import { Accounts, migrateGlobal } from '../src/global/index.ts';
import { nodeGlobalSql, openSqlite } from '@gp/server/node';
import { api, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];
const MIN = 60_000;

const list = (h: Harness, token: string) => api<OwnSessions>(h, 'GET', '/api/auth/sessions', { token });
const signOut = (h: Harness, token: string, id: string) => api(h, 'DELETE', `/api/auth/sessions/${id}`, { token });
const me = (h: Harness, token: string) => api(h, 'GET', '/api/auth/me', { token });
/** The id of the caller's other device, of two. */
const otherOf = async (h: Harness, token: string) => (await list(h, token)).body.sessions.find((s) => !s.current)!.id;

for (const adapter of adapters) {
  describe(`own sessions (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let user: string;
    beforeEach(() => {
      org = `org-${crypto.randomUUID()}`;
      user = `u-${crypto.randomUUID()}`;
    });

    it("lists no one else's sessions", async () => {
      const asking = await setRole(h, user, org, 'user');
      await setRole(h, `other-${user}`, org, 'user');

      const r = await list(h, asking);

      expect(r.body.sessions.map((s) => s.current)).toEqual([true]);
    });

    it('lets a device signed in by the person sign another out', async () => {
      const asking = await setRole(h, user, org, 'user');

      const r = await list(h, asking);

      expect(r.body.mayEnd).toBe(true);
    });

    it("refuses the signed-out device's next request", async () => {
      const lost = await setRole(h, user, org, 'user');
      const asking = await setRole(h, user, org, 'user');

      await signOut(h, asking, await otherOf(h, asking));

      expect((await me(h, lost)).status).toBe(401);
    });

    it('leaves a signed-out device out of the list', async () => {
      await setRole(h, user, org, 'user');
      const asking = await setRole(h, user, org, 'user');

      await signOut(h, asking, await otherOf(h, asking));

      expect((await list(h, asking)).body.sessions.map((s) => s.current)).toEqual([true]);
    });

    it("refuses to sign out someone else's session, which keeps working", async () => {
      const theirs = await setRole(h, `other-${user}`, org, 'user');
      const asking = await setRole(h, user, org, 'user');
      const id = (await list(h, theirs)).body.sessions[0]!.id;

      const r = await signOut(h, asking, id);

      expect([r.status, (await me(h, theirs)).status]).toEqual([404, 200]);
    });

    it('answers not-found for a device signed out already', async () => {
      await setRole(h, user, org, 'user');
      const asking = await setRole(h, user, org, 'user');
      const id = await otherOf(h, asking);
      await signOut(h, asking, id);

      const r = await signOut(h, asking, id);

      expect(r).toEqual({ status: 404, body: { error: 'not-found' } });
    });

    it("closes the signed-out device's live socket at once", async () => {
      await setRole(h, user, org, 'user');
      const phone = await Window.open(h, org, user);
      const closed = new Promise<number>((resolve) => phone.ws.addEventListener('close', (e) => resolve(e.code)));
      const asking = await setRole(h, user, org, 'user');

      await signOut(h, asking, await otherOf(h, asking));

      expect(await closed).toBe(4401);
    });
  });

  describe(`own sessions from a sign-in no longer fresh (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter, { freshSignInMs: 1000 });
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    it('refuses to sign another device out, which keeps working, so a stolen session cannot keep new sign-ins out', async () => {
      const user = `u-${crypto.randomUUID()}`;
      const org = `org-${crypto.randomUUID()}`;
      const other = await setRole(h, user, org, 'user');
      const stale = await setRole(h, user, org, 'user');
      await new Promise((r) => setTimeout(r, 1200)); // past the harness's fresh sign-in time, on the server's own clock

      const r = await signOut(h, stale, await otherOf(h, stale));

      expect([r.body, (await me(h, other)).status]).toEqual([{ error: 'reauth-required' }, 200]);
    });
  });
}

/** One organisation with Anna, its first Admin, on a fake clock; each sign-in a minute after the one before. */
async function church() {
  const clock = { now: 1_000_000 };
  const sql = nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'));
  await migrateGlobal(sql);
  const accounts = new Accounts(sql, { now: () => clock.now });
  const setup = await accounts.members.setup({ name: 'Anna', orgName: 'Lilla Kyrkan' });
  if (setup === 'setup-done') throw new Error('setup');
  const user = setup.userId;
  const signIn = async (device: string, pairedDeviceId: string | null = null) => {
    clock.now += MIN;
    return accounts.members.createSession(user, setup.orgId, device, pairedDeviceId);
  };
  /** A second organisation, Stora Kyrkan, with Anna a member there too. */
  const secondOrg = async () => {
    const id = (await accounts.members.createOrg('Stora Kyrkan')) as string;
    await sql.run(`INSERT INTO memberships (user_id, org_id, role) VALUES (?, ?, 'user')`, [user, id]);
    return id;
  };
  const names = async (currentId: string) => (await accounts.sessions.list(user, currentId)).map((s) => s.deviceName);
  return { clock, accounts, user, org: setup.orgId, signIn, secondOrg, names };
}

describe('own sessions on a fake clock', () => {
  it('lists the asking device first, though another was used since', async () => {
    const c = await church();
    const asking = await c.signIn('Macintosh');
    await c.signIn('iPhone');

    const listed = await c.names(asking.sessionId);

    expect(listed).toEqual(['Macintosh', 'iPhone']);
  });

  it('lists the other devices the latest used first', async () => {
    const c = await church();
    const asking = await c.signIn('Macintosh');
    await c.signIn('iPad');
    await c.signIn('iPhone');

    const listed = await c.names(asking.sessionId);

    expect(listed).toEqual(['Macintosh', 'iPhone', 'iPad']);
  });

  it('leaves out a session unused for longer than the idle limit, as a device with it is refused', async () => {
    const c = await church();
    await c.signIn('Gamla iPaden');
    c.clock.now += ACCOUNT_LIMITS.sessionIdleMs + 1;
    const asking = await c.signIn('Macintosh');

    const listed = await c.names(asking.sessionId);

    expect(listed).toEqual(['Macintosh']);
  });

  it('lists a device that switched organisation once, with both organisations', async () => {
    const c = await church();
    const other = await c.secondOrg();
    const ipad = await c.signIn('iPad');
    c.clock.now += MIN;
    await c.accounts.members.switchOrg(ipad.sessionId, c.user, other);
    const asking = await c.signIn('Macintosh');

    const listed = await c.accounts.sessions.list(c.user, asking.sessionId);

    expect(listed.map((s) => [s.deviceName, s.orgNames])).toEqual([
      ['Macintosh', ['Lilla Kyrkan']],
      ['iPad', ['Stora Kyrkan', 'Lilla Kyrkan']],
    ]);
  });

  it('marks this device once, whichever organisation it switched to', async () => {
    const c = await church();
    const other = await c.secondOrg();
    const mac = await c.signIn('Macintosh');
    const moved = await c.accounts.members.switchOrg(mac.sessionId, c.user, other);
    if (moved === 'not-a-member') throw new Error(moved);

    const listed = await c.accounts.sessions.list(c.user, moved.sessionId);

    expect(listed.map((s) => [s.deviceName, s.current])).toEqual([['Macintosh', true]]);
  });

  it('signs a device out of every organisation it switched to', async () => {
    const c = await church();
    const other = await c.secondOrg();
    const ipad = await c.signIn('iPad');
    const moved = await c.accounts.members.switchOrg(ipad.sessionId, c.user, other);
    if (moved === 'not-a-member') throw new Error(moved);

    await c.accounts.sessions.revoke(c.user, ipad.sessionId);

    expect([await c.accounts.members.session(ipad.token), await c.accounts.members.session(moved.token)]).toEqual([null, null]);
  });

  it("leaves out a Superadmin's visit to another organisation once superadminläge has ended, as it is refused", async () => {
    const c = await church();
    const visited = (await c.accounts.members.createOrg('Grannkyrkan')) as string;
    await c.accounts.members.createSession(c.user, visited, 'Macintosh', null, undefined, c.clock.now + ACCOUNT_LIMITS.superModeMs);
    c.clock.now += ACCOUNT_LIMITS.superModeMs + MIN;
    const asking = await c.signIn('iPhone');

    const listed = await c.names(asking.sessionId);

    expect(listed).toEqual(['iPhone']);
  });

  it("disconnects a paired device whose sign-in is ended, as the host's Koppla från does", async () => {
    const c = await church();
    await c.accounts.pairing.newPairCode('123456', ACCOUNT_LIMITS.pairCodeTtlMs, c.user, c.org);
    const claimed = await c.accounts.pairing.claimPairCode('123456', 'iPad', ACCOUNT_LIMITS.pairCodeAttempts);
    const ipad = await c.signIn('iPad', claimed!.deviceId);

    await c.accounts.sessions.revoke(c.user, ipad.sessionId);

    expect((await c.accounts.pairing.pairedDevices())[0]!.revokedAt).not.toBeNull();
  });
});
