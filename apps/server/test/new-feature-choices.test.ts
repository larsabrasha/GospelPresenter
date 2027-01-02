// Whom the new features are on for (docs/new-features.md, "Choices"), on every kind of global database, with made-up
// names and a made-up clock; that the choices go with whom they are for; and what a stranger is told of them.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newFeaturesOn, type AuthState, type NewFeatureList } from '@gp/core';
import { Accounts, migrateGlobal, type GlobalSql } from '../src/global/index.ts';
import { emptyGlobal } from './global-database.ts';
import { api, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const list: NewFeatureList = {
  singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' },
  paperMoon: { title: { sv: 'Pappersmåne', en: 'Paper moon' }, issue: 2, added: '2027-01-03' },
};

const NOW = Date.UTC(2027, 0, 11, 8);
const everyone = (feature: string, on: boolean, from: unknown = 0): [string, unknown[]] => ['INSERT INTO new_features VALUES (?, ?, ?)', [feature, on ? 1 : 0, from]];
const target = (feature: string, kind: 'org' | 'user', id: string, from: unknown = 0): [string, unknown[]] => [
  'INSERT INTO new_feature_targets VALUES (?, ?, ?, ?)',
  [kind, id, feature, from],
];

describe.each(adapters)('%s adapter: a new feature', (adapter) => {
  let db: { sql: GlobalSql; close(): Promise<void> };
  beforeAll(async () => {
    db = await emptyGlobal(adapter);
    await migrateGlobal(db.sql);
  });
  afterAll(() => db?.close());
  beforeEach(async () => {
    for (const t of ['new_features', 'new_feature_targets', 'memberships', 'users', 'orgs']) await db.sql.run(`DELETE FROM ${t}`);
  });

  /** A server with the setting `setting`, whose clock shows `now`. */
  const server = (setting: 'on' | 'off' = 'off', now = NOW) =>
    new Accounts(db.sql, { now: () => now, newFeatures: newFeaturesOn(setting, list) as ReadonlySet<never>, newFeatureList: list });
  const on = async (who: { orgId: string; userId?: string }, accounts = server()) => [...(await accounts.newFeaturesFor(who))] as string[];

  it('is as the setting says while nobody has chosen', async () => {
    const answers = [await on({ orgId: 'a', userId: 'anna' }, server('on')), await on({ orgId: 'a', userId: 'anna' }, server('off'))];

    expect(answers).toEqual([['singingFish', 'paperMoon'], []]);
  });

  it('is on for everyone when everyone is chosen, and leaves the others as they were', async () => {
    await db.sql.batch([everyone('singingFish', true)]);

    expect(await on({ orgId: 'a', userId: 'anna' })).toEqual(['singingFish']);
  });

  it('is off once chosen off, though the setting is on', async () => {
    await db.sql.batch([everyone('singingFish', false)]);

    expect(await on({ orgId: 'a', userId: 'anna' }, server('on'))).toEqual(['paperMoon']);
  });

  it('is on for one organisation and off for another', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'org', 'a')]);

    const answers = [await on({ orgId: 'a', userId: 'anna' }), await on({ orgId: 'b', userId: 'anna' })];

    expect(answers).toEqual([['singingFish'], []]);
  });

  it('is on for one user and off for another in the same organisation', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'user', 'anna')]);

    const answers = [await on({ orgId: 'a', userId: 'anna' }), await on({ orgId: 'a', userId: 'bo' })];

    expect(answers).toEqual([['singingFish'], []]);
  });

  it('follows a user to every organisation', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'user', 'anna')]);

    expect(await on({ orgId: 'b', userId: 'anna' })).toEqual(['singingFish']);
  });

  it('is on for a guest or a kiosk by its organisation', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'org', 'a')]);

    expect(await on({ orgId: 'a' })).toEqual(['singingFish']);
  });

  it('is off for a guest or a kiosk when only a user is chosen', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'user', 'anna')]);

    expect(await on({ orgId: 'a' })).toEqual([]);
  });

  it('does not take a user for an organisation with the same id', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'org', 'same')]);

    expect(await on({ orgId: 'a', userId: 'same' })).toEqual([]);
  });

  it('does not take an organisation for a user with the same id', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'user', 'same')]);

    expect(await on({ orgId: 'same', userId: 'anna' })).toEqual([]);
  });

  // SQLite keeps NaN as NULL: a start time that came to nothing must not read as "at once".
  it.each([
    ['empty', null],
    ['not a number', Number.NaN],
    ['without an end', Number.POSITIVE_INFINITY],
    ['a part of a millisecond', 1.5],
    ['before 1970', -1],
    ['a text', 'soon'],
  ])('is not saved with a start time that is %s', async (_what, from) => {
    const saves = [everyone('singingFish', true, from), everyone('singingFish', false, from), target('singingFish', 'org', 'a', from), target('singingFish', 'user', 'anna', from)];

    const answers = await Promise.allSettled(saves.map(([sql, params]) => db.sql.run(sql, params)));

    expect(answers.map((a) => a.status)).toEqual(saves.map(() => 'rejected'));
    expect(await on({ orgId: 'a', userId: 'anna' })).toEqual([]);
  });

  it('is not saved as off for everyone with a start time', async () => {
    const [sql, params] = everyone('singingFish', false, NOW);

    await expect(db.sql.run(sql, params)).rejects.toThrow();
  });

  it('asks the database nothing while the list is empty', async () => {
    const asked: string[] = [];
    const counted: GlobalSql = { ...db.sql, all: (sql, params) => (asked.push(sql), db.sql.all(sql, params)) };
    const accounts = new Accounts(counted, { newFeatureList: {} });

    const answers = [await accounts.newFeaturesForAll(), await accounts.newFeaturesFor({ orgId: 'a', userId: 'anna' })];

    expect([answers.map((a) => a.size), asked]).toEqual([[0, 0], []]);
  });

  it('is off, and the fault logged, when the choices cannot be read', async () => {
    const logged: Record<string, unknown>[] = [];
    const broken: GlobalSql = { ...db.sql, all: (_sql, params) => db.sql.all('SELECT * FROM no_such_table', params?.slice(0, 0)) };
    const accounts = new Accounts(broken, { newFeatures: newFeaturesOn('on', list) as ReadonlySet<never>, newFeatureList: list, log: (e) => void logged.push(e) });

    const answer = await accounts.newFeaturesFor({ orgId: 'a', userId: 'anna' });

    expect([...answer]).toEqual([]);
    expect(logged).toMatchObject([{ event: 'new-features-failed' }]);
  });

  it('is on when one choice counts, though another is planned', async () => {
    await db.sql.batch([everyone('singingFish', true, NOW + 1000), target('singingFish', 'org', 'a')]);

    expect(await on({ orgId: 'a' })).toEqual(['singingFish']);
  });

  it('is on for everyone only by everyone’s choice', async () => {
    await db.sql.batch([everyone('singingFish', false), target('singingFish', 'org', 'a'), target('singingFish', 'user', 'anna'), everyone('paperMoon', true)]);

    expect([...(await server().newFeaturesForAll())]).toEqual(['paperMoon']);
  });

  it('this server has no code for is not named, whatever is chosen', async () => {
    await db.sql.batch([everyone('longGone', true)]);

    expect(await on({ orgId: 'a', userId: 'anna' })).toEqual([]);
  });

  describe.each([
    ['everyone', (from: number) => [everyone('singingFish', true, from)]],
    ['an organisation', (from: number) => [everyone('singingFish', false), target('singingFish', 'org', 'a', from)]],
    ['a user', (from: number) => [everyone('singingFish', false), target('singingFish', 'user', 'anna', from)]],
  ])('with a start time for %s', (_, chosen) => {
    // What Sweden's clocks show (packages/core/src/time-zone.ts, `instantOf`) and the instant saved for it. On 28 March
    // they go from 02:00 to 03:00, so 02:30 is never shown and means half past three; on 31 October they go from 03:00
    // back to 02:00, so 02:30 is shown twice and means the second.
    it.each([
      ['2027-01-11 09:00', Date.UTC(2027, 0, 11, 8)],
      ['2027-03-28 01:59, the minute before summer time', Date.UTC(2027, 2, 28, 0, 59)],
      ['2027-03-28 02:30, which is skipped', Date.UTC(2027, 2, 28, 1, 30)],
      ['2027-03-28 09:00', Date.UTC(2027, 2, 28, 7)],
      ['2027-10-31 02:30, which is shown twice', Date.UTC(2027, 9, 31, 1, 30)],
      ['2027-10-31 09:00', Date.UTC(2027, 9, 31, 8)],
    ])('is off until %s and on from it', async (_wall, instant) => {
      await db.sql.batch(chosen(instant));

      const answers = await Promise.all([instant - 1, instant, instant + 3_600_000].map((now) => on({ orgId: 'a', userId: 'anna' }, server('off', now))));

      expect(answers).toEqual([[], ['singingFish'], ['singingFish']]);
    });

    it('is off before it where the setting is on', async () => {
      await db.sql.batch(chosen(NOW + 1));

      expect(await on({ orgId: 'a', userId: 'anna' }, server('on'))).not.toContain('singingFish');
    });
  });

  describe('chosen for one who is deleted', () => {
    /** Anna in both organisations, Bo in `a` only, and the feature on for each of them. */
    const people = () =>
      db.sql.batch([
        ["INSERT INTO orgs VALUES ('a', 'A', 1), ('b', 'B', 1)", []],
        ["INSERT INTO users (id, name, created_at) VALUES ('anna', 'Anna', 1), ('bo', 'Bo', 1)", []],
        ["INSERT INTO memberships VALUES ('anna', 'a', 'admin'), ('anna', 'b', 'admin'), ('bo', 'a', 'user')", []],
        everyone('singingFish', false),
        target('singingFish', 'org', 'a'),
        target('singingFish', 'org', 'b'),
        target('singingFish', 'user', 'anna'),
        target('singingFish', 'user', 'bo'),
      ]);
    const left = async () => (await db.sql.all('SELECT kind, target_id FROM new_feature_targets ORDER BY kind, target_id')).map((r) => `${String(r.kind)} ${String(r.target_id)}`);

    it('goes with a deleted user', async () => {
      await people();

      await server().members.deleteUser('bo');

      expect(await left()).toEqual(['org a', 'org b', 'user anna']);
    });

    it('goes with a user removed from their only organisation', async () => {
      await people();

      await server().members.removeMember('bo', 'a');

      expect(await left()).toEqual(['org a', 'org b', 'user anna']);
    });

    it('stays for a user who is still in another organisation', async () => {
      await people();

      await server().members.removeMember('anna', 'b');

      expect(await left()).toEqual(['org a', 'org b', 'user anna', 'user bo']);
    });

    it('stays when the last admin is not removed', async () => {
      await people();
      await db.sql.run("DELETE FROM memberships WHERE user_id = 'anna' AND org_id = 'b'");

      const answer = await server().members.removeMember('anna', 'a');

      expect(answer).toBe('last-admin');
      expect(await left()).toEqual(['org a', 'org b', 'user anna', 'user bo']);
    });

    it('goes with a deleted organisation and with the users who go with it', async () => {
      await people();

      await server().members.deleteOrg('a');

      expect(await left()).toEqual(['org b', 'user anna']);
    });

    it('is off for the others when the last choice has gone, though the setting is on', async () => {
      await people();
      await db.sql.run("DELETE FROM new_feature_targets WHERE target_id <> 'bo'");

      await server('on').members.deleteUser('bo');

      expect(await on({ orgId: 'a', userId: 'anna' }, server('on'))).not.toContain('singingFish');
    });
  });
});

describe.each(adapters)('%s adapter: the answer without signing in', (adapter) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapter, { newFeatures: { list } });
    await api(h, 'GET', '/api/auth/state'); // the Worker makes its tables on its first request
  }, 60_000);
  afterAll(() => h?.close());

  it('names what is on for everyone now, and nothing planned or chosen for some', async () => {
    await h.globalSql!("INSERT INTO new_features VALUES ('singingFish', 1, 0), ('paperMoon', 1, 32503680000000)");
    await h.globalSql!("INSERT INTO new_feature_targets VALUES ('org', 'secret-org', 'paperMoon', 0), ('user', 'secret-user', 'paperMoon', 0)");

    const r = await api<AuthState>(h, 'GET', '/api/auth/state');

    expect(r.body.newFeatures).toEqual(['singingFish']);
    expect(JSON.stringify(r.body)).not.toMatch(/paperMoon|secret/);
  });

  it('comes all the same when the choices cannot be read, so the sign-in page opens', async () => {
    await h.globalSql!('ALTER TABLE new_features RENAME TO new_features_gone');

    const r = await api<AuthState>(h, 'GET', '/api/auth/state');

    expect([r.status, r.body.newFeatures, r.body.setupRequired]).toEqual([200, [], true]);
  });
});
