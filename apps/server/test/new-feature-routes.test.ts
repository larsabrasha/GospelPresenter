// A Superadmin's page of new features over HTTP, on every adapter (docs/new-features.md, "Choices"): only a Superadmin
// in superadminläge reads and makes the choices, each change is logged, and each kind of caller is told its own answer.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newFeaturesOn, type KioskMe, type KioskStart, type Me, type NewFeatureChoices, type NewFeatureDetail, type NewFeatureList, type NewFeaturesAnswer, type NewFeatureTargets } from '@gp/core';
import { Accounts, migrateGlobal, type GlobalSql } from '../src/global/index.ts';
import { emptyGlobal } from './global-database.ts';
import { api, device, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const list: NewFeatureList = {
  singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' },
  paperMoon: { title: { sv: 'Pappersmåne', en: 'Paper moon' }, issue: 2, added: '2027-01-03' },
};
const FISH = '/api/new-feature-choices/singingFish';
const LATER = Date.UTC(2099, 0, 1);

describe.each(adapters)('%s adapter: the new features over HTTP', (adapter) => {
  let h: Harness;
  let org: string;
  let other: string;
  let su: string;
  let anna: string;
  beforeAll(async () => {
    h = await startAdapter(adapter, { newFeatures: { list } });
  }, 60_000);
  afterAll(() => h?.close());
  beforeEach(async () => {
    [org, other] = [`org-${crypto.randomUUID()}`, `org-${crypto.randomUUID()}`];
    su = await setRole(h, 'sam', org, 'superAdmin');
    anna = await setRole(h, `anna-${org}`, org, 'admin');
    await setRole(h, 'otto', other, 'admin');
    for (const t of ['new_features', 'new_feature_targets', 'audit_log']) await h.globalSql!(`DELETE FROM ${t}`);
  });

  const put = (body: unknown, token = su, path = FISH) => api<NewFeatureDetail & { error?: string }>(h, 'PUT', path, { token, body });
  const remove = (path: string, token = su) => api<NewFeatureDetail>(h, 'DELETE', `${FISH}${path}`, { token });
  const featuresOf = async (token: string) => (await api<Me>(h, 'GET', '/api/auth/me', { token })).body.newFeatures;
  const openFeatures = async (query = '') => (await api<NewFeaturesAnswer>(h, 'GET', `/api/new-features${query}`)).body.newFeatures;

  describe('a caller who is not in superadminläge', () => {
    const calls: [string, string, unknown?][] = [
      ['GET', '/api/new-feature-choices'],
      ['GET', '/api/new-feature-targets'],
      ['GET', FISH],
      ['PUT', FISH, { kind: 'everyone', startsAt: 'now' }],
      ['DELETE', FISH],
      ['DELETE', `${FISH}/everyone`],
      ['DELETE', `${FISH}/user/sam`],
    ];

    it.each(calls)('is refused %s %s', async (method, path, body) => {
      await put({ kind: 'user', id: 'sam', startsAt: 'now' });
      await h.globalSql!('UPDATE sessions SET super_until = NULL WHERE user_id = ?', 'sam');

      const answers = [await api(h, method, path, { body }), await api(h, method, path, { token: anna, body }), await api(h, method, path, { token: su, body })];

      expect(answers.map((a) => a.status)).toEqual([401, 403, 403]);
      su = await setRole(h, 'sam', org, 'superAdmin');
      expect((await api<NewFeatureDetail>(h, 'GET', FISH, { token: su })).body).toMatchObject({ everyone: null, users: [{ id: 'sam' }] });
    });
  });

  it('lists every feature with whom it is on for', async () => {
    await put({ kind: 'org', id: other, startsAt: LATER });

    const r = await api<NewFeatureChoices[]>(h, 'GET', '/api/new-feature-choices', { token: su });

    expect(r.body).toEqual([
      { id: 'singingFish', feature: list.singingFish, everyone: null, orgs: [{ id: other, name: other, startsAt: LATER }], users: [] },
      { id: 'paperMoon', feature: list.paperMoon, everyone: null, orgs: [], users: [] },
    ]);
  });

  it('names whom a feature can be turned on for, each user with their organisations', async () => {
    const r = await api<NewFeatureTargets>(h, 'GET', '/api/new-feature-targets', { token: su });

    expect(r.body.orgs).toContainEqual({ id: other, name: other });
    expect(r.body.users).toContainEqual({ id: `anna-${org}`, name: `anna-${org}`, orgs: [org] });
  });

  it('a change is answered with the feature as it is now, and who made the change', async () => {
    const r = await put({ kind: 'org', id: org, startsAt: 'now' });

    expect(r.body).toMatchObject({ id: 'singingFish', orgs: [{ id: org, startsAt: null }], changes: [{ by: 'sam', what: 'on', kind: 'org', name: org, startsAt: null }] });
  });

  it.each([
    ['none', undefined],
    ['empty', null],
    ['in seconds', Math.round(LATER / 1000)],
    ['zero', 0],
    ['a part of a millisecond', LATER + 0.5],
    ['a date as text', '2027-01-11'],
    ['in the year 2200', Date.UTC(2200, 0, 1)],
  ])('a start time that is %s is refused, and nothing turned on', async (_what, startsAt) => {
    const answers = [await put({ kind: 'everyone', startsAt }), await put({ kind: 'org', id: org, startsAt }), await put({ kind: 'user', id: 'sam', startsAt })];

    expect(answers.map((a) => a.status)).toEqual([400, 400, 400]);
    expect((await api<NewFeatureDetail>(h, 'GET', FISH, { token: su })).body).toMatchObject({ everyone: null, orgs: [], users: [], changes: [] });
  });

  it.each([
    ['a feature the server has no code for', '/api/new-feature-choices/longGone', { kind: 'everyone', startsAt: 'now' }],
    ['a name every object has', '/api/new-feature-choices/constructor', { kind: 'everyone', startsAt: 'now' }],
    ['an organisation that is not there', FISH, { kind: 'org', id: 'nobody', startsAt: 'now' }],
    ['a user who is not there', FISH, { kind: 'user', id: 'nobody', startsAt: 'now' }],
  ])('%s is not found', async (_what, path, body) => {
    const r = await put(body, su, path);

    expect([r.status, r.body]).toEqual([404, { error: 'not-found' }]);
  });

  it('a choice taken away leaves the others', async () => {
    await put({ kind: 'org', id: org, startsAt: 'now' });
    await put({ kind: 'user', id: 'sam', startsAt: 'now' });

    const r = await remove(`/org/${org}`);

    expect(r.body).toMatchObject({ orgs: [], users: [{ id: 'sam' }], changes: [{ what: 'off', kind: 'org', name: org }, { what: 'on' }, { what: 'on' }] });
  });

  it('every choice is taken away at once', async () => {
    await put({ kind: 'everyone', startsAt: 'now' });
    await put({ kind: 'user', id: 'sam', startsAt: 'now' });

    const r = await remove('');

    expect(r.body).toMatchObject({ everyone: null, orgs: [], users: [] });
  });

  describe('whom it is on for', () => {
    it('comes with who is signed in: by their own choice, in every organisation', async () => {
      await put({ kind: 'user', id: 'otto', startsAt: 'now' });
      const inOrg = await setRole(h, 'otto', org, 'user');

      expect([await featuresOf(inOrg), await featuresOf(anna)]).toEqual([['singingFish'], []]);
    });

    it('changes with the organisation the signed-in person is in', async () => {
      await put({ kind: 'org', id: org, startsAt: 'now' });
      const there = await setRole(h, 'bo', other, 'user');
      await setRole(h, 'bo', org, 'user');
      const before = await featuresOf(there);

      const moved = await api<{ token: string; me: Me }>(h, 'POST', '/api/auth/switch',{ token: there, body: { orgId: org } });

      expect([before, moved.body.me?.newFeatures]).toEqual([[], ['singingFish']]);
    });

    it("is the organisation's for a Superadmin who visits it", async () => {
      await put({ kind: 'org', id: other, startsAt: 'now' });

      const visit = await api<{ token: string; me: Me }>(h, 'POST', '/api/auth/switch',{ token: su, body: { orgId: other } });

      expect([visit.body.me?.orgId, visit.body.me?.newFeatures]).toEqual([other, ['singingFish']]);
    });

    it("is the organisation's for a kiosk, and never its Admin's own", async () => {
      await put({ kind: 'org', id: org, startsAt: 'now' });
      await put({ kind: 'user', id: `anna-${org}`, startsAt: 'now' }, su, '/api/new-feature-choices/paperMoon');
      const waiting = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: {} })).body as Extract<KioskStart, { code: string }>;
      const added = await api<{ kiosk: { id: string } }>(h, 'POST', '/api/kiosks/claim', { token: anna, body: { code: waiting.code, name: 'Kyrksal' } });
      const { token } = (await api<KioskStart>(h, 'POST', '/api/kiosk/start', { body: { id: waiting.id } })).body as Extract<KioskStart, { token: string }>;

      const kiosk = (await api<KioskMe>(h, 'GET', '/api/kiosk/me', { token })).body.newFeatures;
      const itsGuest = await openFeatures(`?kiosk=${added.body.kiosk.id}`);

      expect([kiosk, itsGuest]).toEqual([['singingFish'], ['singingFish']]);
    });

    it("is the organisation's for a guest of its public output and for its saved screen", async () => {
      await put({ kind: 'org', id: org, startsAt: 'now' });
      const admin = await device(h, org, `anna-${org}`, 'admin');
      await admin.client.mutate('createDisplay', { id: 'K1', name: 'Kyrksal', code: 'rstuvwx', kind: 'screen' });
      await admin.client.mutate('createDisplay', { id: 'K2', name: 'Följ med', code: 'hjkmnpq', kind: 'public' });
      await admin.client.sync();

      const answers = [await openFeatures('?watch=hjkmnpq'), await openFeatures('?display=rstuvwx')];
      await admin.client.close();

      expect(answers).toEqual([['singingFish'], ['singingFish']]);
    });

    it('is only everyone’s for a screen nobody has paired, an unknown code and a page that names nothing', async () => {
      await put({ kind: 'org', id: org, startsAt: 'now' });
      await put({ kind: 'everyone', startsAt: 'now' }, su, '/api/new-feature-choices/paperMoon');
      const screen = (await api<{ id: string }>(h, 'POST', '/api/screen', { body: {} })).body.id;

      const answers = [await openFeatures(), await openFeatures(`?screen=${screen}`), await openFeatures('?watch=qqqqqqq'), await openFeatures('?kiosk=nobody')];

      expect(answers).toEqual([['paperMoon'], ['paperMoon'], ['paperMoon'], ['paperMoon']]);
    });

    it('says nothing to a stranger of a plan or whom it is for', async () => {
      await put({ kind: 'org', id: org, startsAt: 'now' });
      await put({ kind: 'everyone', startsAt: LATER });

      const r = await api(h, 'GET', '/api/auth/state');

      expect(r.body).toMatchObject({ newFeatures: [] });
      expect(JSON.stringify(r.body)).not.toMatch(new RegExp(`singingFish|${org}|${LATER}`));
    });
  });
});

describe.each(adapters)('%s adapter: a choice of a new feature', (adapter) => {
  const NOW = Date.UTC(2027, 0, 11, 8);
  let db: { sql: GlobalSql; close(): Promise<void> };
  beforeAll(async () => {
    db = await emptyGlobal(adapter);
    await migrateGlobal(db.sql);
  });
  afterAll(() => db?.close());
  beforeEach(async () => {
    for (const t of ['new_features', 'new_feature_targets', 'audit_log', 'mcp_keys', 'sessions', 'memberships', 'users', 'orgs']) await db.sql.run(`DELETE FROM ${t}`);
    await db.sql.batch([
      ["INSERT INTO orgs VALUES ('a', 'Ateljén', 1), ('b', 'Brygghuset', 1)", []],
      ["INSERT INTO users (id, name, created_at) VALUES ('sam', 'Sam', 1), ('anna', 'Anna', 1)", []],
      ["INSERT INTO memberships VALUES ('sam', 'a', 'admin'), ('anna', 'a', 'user')", []],
    ]);
  });
  const server = (setting: 'on' | 'off' = 'off', now = NOW) =>
    new Accounts(db.sql, { now: () => now, newFeatures: newFeaturesOn(setting, list) as ReadonlySet<never>, newFeatureList: list });
  const choices = (...args: Parameters<typeof server>) => server(...args).newFeatureChoices;
  const rows = async (table: string) => Number((await db.sql.all(`SELECT count(*) AS n FROM ${table}`))[0]!.n);

  it('for one organisation turns the feature off for the others, where the setting has it on', async () => {
    const before = await choices('on').one('singingFish');

    await choices('on').choose('sam', 'singingFish', { kind: 'org', id: 'a', startsAt: 'now' });

    const after = await choices('on').one('singingFish');
    expect([before!.everyone, after!.everyone]).toEqual([{ startsAt: null, bySetting: true }, null]);
    expect([...(await server('on').newFeaturesFor({ orgId: 'b' }))]).toEqual(['paperMoon']);
  });

  it('for one whose account or organisation is gone saves nothing and logs nothing', async () => {
    const saved = await choices().choose('sam', 'singingFish', { kind: 'user', id: 'nobody', startsAt: 'now' });

    expect([saved, await rows('new_features'), await rows('new_feature_targets'), await rows('audit_log')]).toEqual([false, 0, 0, 0]);
  });

  it('that cannot be logged is not saved', async () => {
    const choose = choices().choose(null as never, 'singingFish', { kind: 'org', id: 'a', startsAt: 'now' });

    await expect(choose).rejects.toThrow();
    expect([await rows('new_features'), await rows('new_feature_targets')]).toEqual([0, 0]);
  });

  it('with a time that has been is at once', async () => {
    await choices().choose('sam', 'singingFish', { kind: 'everyone', startsAt: NOW - 1 });

    expect(await choices().one('singingFish')).toMatchObject({ everyone: { startsAt: null }, changes: [{ what: 'on', startsAt: null }] });
  });

  it('that was planned reads as on from its time', async () => {
    await choices().choose('sam', 'singingFish', { kind: 'user', id: 'anna', startsAt: NOW + 1000 });

    const answers = [await choices('off', NOW + 999).one('singingFish'), await choices('off', NOW + 1000).one('singingFish')];

    expect(answers.map((a) => a!.users)).toEqual([[{ id: 'anna', name: 'Anna', orgs: ['Ateljén'], startsAt: NOW + 1000 }], [{ id: 'anna', name: 'Anna', orgs: ['Ateljén'], startsAt: null }]]);
  });

  it.each([
    ['user', 'anna', 'Anna'],
    ['org', 'b', 'Brygghuset'],
  ] as const)('leaves no name in the log of a deleted %s (ORG-R12)', async (kind, id, name) => {
    await choices().choose('sam', 'singingFish', { kind, id, startsAt: 'now' });
    await choices().remove('sam', 'singingFish', kind, id);
    const before = (await choices().one('singingFish'))!.changes;

    await (kind === 'user' ? server().members.deleteUser(id) : server().members.deleteOrg(id));

    const after = (await choices().one('singingFish'))!.changes;
    expect([before, after].map((changes) => changes.map((c) => [c.what, c.kind, c.name]))).toEqual([name, null].map((n) => [['off', kind, n], ['on', kind, n]]));
    expect(JSON.stringify(await db.sql.all('SELECT * FROM audit_log'))).not.toContain(name);
  });

  it('taken away twice is logged once', async () => {
    await choices().choose('sam', 'singingFish', { kind: 'everyone', startsAt: 'now' });
    await choices().remove('sam', 'singingFish', 'everyone', null);

    await choices().remove('sam', 'singingFish', 'everyone', null);

    expect((await choices().one('singingFish'))!.changes.map((c) => c.what)).toEqual(['off', 'on']);
  });

  it('for everyone by the setting is taken away for good', async () => {
    await choices('on').remove('sam', 'singingFish', 'everyone', null);

    expect(await choices('on').one('singingFish')).toMatchObject({ everyone: null, changes: [{ what: 'off', kind: 'everyone' }] });
  });

  it('all taken away is logged one by one, with their names', async () => {
    await choices().choose('sam', 'singingFish', { kind: 'org', id: 'a', startsAt: 'now' });
    await choices().choose('sam', 'singingFish', { kind: 'org', id: 'b', startsAt: 'now' });
    await choices().choose('sam', 'singingFish', { kind: 'user', id: 'anna', startsAt: 'now' });

    await choices().removeAll('sam', 'singingFish');

    const off = (await choices().one('singingFish'))!.changes.filter((c) => c.what === 'off');
    expect(off.map((c) => c.name).toSorted()).toEqual(['Anna', 'Ateljén', 'Brygghuset']);
  });

  it('of a feature this server has no code for is listed last, and goes without a trace in the list', async () => {
    await db.sql.run("INSERT INTO new_features VALUES ('longGone', 1, 0)");
    const before = (await choices().all()).map((f) => [f.id, !!f.feature]);

    await choices().removeAll('sam', 'longGone');

    const after = (await choices().all()).map((f) => f.id);
    expect([before, after]).toEqual([[['singingFish', true], ['paperMoon', true], ['longGone', false]], ['singingFish', 'paperMoon']]);
  });

  it('shows the latest five changes, newest first', async () => {
    for (let i = 1; i <= 6; i++) await choices('off', NOW + i).choose('sam', 'singingFish', { kind: 'org', id: 'a', startsAt: NOW + i * 1000 });

    const { changes } = (await choices().one('singingFish'))!;

    expect(changes.map((c) => c.at - NOW)).toEqual([6, 5, 4, 3, 2]);
  });

  it("counts for an MCP key by its owner and its organisation", async () => {
    const at = server();
    await choices().choose('sam', 'singingFish', { kind: 'user', id: 'anna', startsAt: 'now' });
    await choices().choose('sam', 'paperMoon', { kind: 'org', id: 'a', startsAt: 'now' });
    await db.sql.run('UPDATE users SET mcp = 1');
    const made = await at.mcpKeys.create('anna', 'a', 'Claude');

    const caller = await at.mcpKeys.authenticate((made as { secret: string }).secret);

    expect([...(await at.newFeaturesFor(caller!))]).toEqual(['singingFish', 'paperMoon']);
  });
});
