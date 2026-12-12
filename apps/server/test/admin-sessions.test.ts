// Everyone's sessions for a Superadmin in superadminläge (Lars, 2026-12-12; docs/accounts-and-roles.md): one user's,
// one organisation's or all, which are active now, and ending them. Over HTTP on every server adapter. One's own
// sessions: sessions.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { nodeGlobalSql, openSqlite } from '@gp/server/node';
import type { AdminSessions, OrgRow } from '@gp/core';
import { Accounts, migrateGlobal } from '../src/global/index.ts';
import { api, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const list = (h: Harness, token: string, query = '') => api<AdminSessions>(h, 'GET', `/api/admin/sessions${query}`, { token });
const end = (h: Harness, token: string, id: string) => api(h, 'DELETE', `/api/admin/sessions/${id}`, { token });
const me = (h: Harness, token: string) => api(h, 'GET', '/api/auth/me', { token });

for (const adapter of adapters) {
  describe(`a Superadmin's sessions (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let user: string;
    let superAdmin: string;
    beforeEach(() => {
      org = `org-${crypto.randomUUID()}`;
      user = `u-${crypto.randomUUID()}`;
      superAdmin = `s-${crypto.randomUUID()}`;
    });

    it('refuses an Admin', async () => {
      const admin = await setRole(h, user, org, 'admin');

      const r = await list(h, admin);

      expect(r.status).toBe(403);
    });

    it("lists another user's sign-in as active, with their organisation", async () => {
      await setRole(h, user, org, 'user');
      const asking = await setRole(h, superAdmin, org, 'superAdmin');

      const r = await list(h, asking, `?user=${user}`);

      expect(r.body.sessions.map((s) => [s.kind, s.active, s.current, s.orgNames.length])).toEqual([['device', true, false, 1]]);
    });

    it("lists an organisation's members' sign-ins and no one else's", async () => {
      await setRole(h, user, org, 'user');
      await setRole(h, `other-${user}`, `other-${org}`, 'user');
      const asking = await setRole(h, superAdmin, `home-${org}`, 'superAdmin');

      const r = await list(h, asking, `?org=${org}`);

      expect(r.body.sessions.map((s) => s.userId)).toEqual([user]);
    });

    it("refuses an ended sign-in's next request", async () => {
      const theirs = await setRole(h, user, org, 'user');
      const asking = await setRole(h, superAdmin, org, 'superAdmin');
      const [session] = (await list(h, asking, `?user=${user}`)).body.sessions;

      await end(h, asking, session!.id);

      expect((await me(h, theirs)).status).toBe(401);
    });

    it("refuses to end the Superadmin's own sign-in", async () => {
      const asking = await setRole(h, superAdmin, org, 'superAdmin');
      const own = (await list(h, asking, `?user=${superAdmin}`)).body.sessions.find((s) => s.current)!;

      const r = await end(h, asking, own.id);

      expect([r.status, (await me(h, asking)).status]).toEqual([409, 200]);
    });

    it("Logga ut överallt ends every sign-in of the user's", async () => {
      const first = await setRole(h, user, org, 'user');
      const second = await setRole(h, user, org, 'user');
      const asking = await setRole(h, superAdmin, org, 'superAdmin');

      await api(h, 'DELETE', `/api/admin/users/${user}/sessions`, { token: asking });

      expect([(await me(h, first)).status, (await me(h, second)).status]).toEqual([401, 401]);
    });

    it('counts the members active in an organisation', async () => {
      await setRole(h, user, org, 'user');
      await setRole(h, `other-${user}`, org, 'user');
      const asking = await setRole(h, superAdmin, `home-${org}`, 'superAdmin');

      const r = await api<OrgRow[]>(h, 'GET', '/api/orgs', { token: asking });

      expect(r.body.find((o) => o.id === org)?.active).toBe(2);
    });
  });
}

/** Anna's Macintosh in Lilla Kyrkan, which visited Grannkyrkan in superadminläge for a minute that has since ended. */
async function visited() {
  const clock = { now: 1_000_000 };
  const sql = nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'));
  await migrateGlobal(sql);
  const accounts = new Accounts(sql, { now: () => clock.now });
  const setup = await accounts.members.setup({ name: 'Anna', orgName: 'Lilla Kyrkan' });
  if (setup === 'setup-done') throw new Error('setup');
  const org = (await accounts.members.createOrg('Grannkyrkan')) as string;
  // One sign-in: the Macintosh in Lilla Kyrkan switched to Grannkyrkan, as switchOrg makes it.
  const home = await accounts.members.createSession(setup.userId, setup.orgId, 'Macintosh');
  const visit = await accounts.members.createSession(setup.userId, org, 'Macintosh', null, undefined, clock.now + 60_000);
  await sql.run('UPDATE sessions SET sign_in_id = ? WHERE id IN (?, ?)', [home.sessionId, home.sessionId, visit.sessionId]);
  clock.now += 2 * 60_000;
  return { accounts, org };
}

describe("a Superadmin's visit once superadminläge has ended", () => {
  it('is not counted as active in the organisation visited', async () => {
    const { accounts, org } = await visited();

    const orgs = await accounts.members.listOrgs();

    expect(orgs.find((o) => o.id === org)?.active).toBe(0);
  });

  it("does not list the sign-in on the visited organisation's page", async () => {
    const { accounts, org } = await visited();

    const listed = await accounts.sessions.listAny({ orgId: org }, 'none');

    expect(listed).toEqual([]);
  });
});
