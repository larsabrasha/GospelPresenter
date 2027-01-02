// The global database from version 20 to 21, the new features' choices, on every kind of it: there is no way back past
// it (a server refuses a database newer than itself), so it is tried empty, with a church in it, stopped halfway, run
// twice, and by two servers at once, as two of a Worker's isolates may.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { schemaMetaDdl } from '@gp/core';
import { globalSchemaPlan, migrateGlobal, type GlobalSql, type Row } from '../src/global/index.ts';
import { emptyGlobal } from './global-database.ts';
import type { AdapterName } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const version = async (sql: GlobalSql) => (await sql.all('SELECT version FROM _schema'))[0]?.version;
/** What the database is made of, without D1's own tables. */
const shape = (sql: GlobalSql) => sql.all("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, name");
const newTables = async (sql: GlobalSql) => (await shape(sql)).filter((r) => r.type === 'table' && String(r.name).startsWith('new_feature'));

/** Every row of every table but the version's. */
async function rows(sql: GlobalSql): Promise<Record<string, Row[]>> {
  const tables = (await shape(sql)).filter((r) => r.type === 'table' && r.name !== '_schema').map((r) => String(r.name));
  const all: Record<string, Row[]> = {};
  for (const t of tables) all[t] = await sql.all(`SELECT * FROM ${t} ORDER BY rowid`);
  return all;
}

describe.each(adapters)('%s adapter: the global database from version 20', (adapter) => {
  let db: { sql: GlobalSql; close(): Promise<void> };
  /** At version 20, as the migrations made it until then. */
  beforeEach(async () => {
    db = await emptyGlobal(adapter);
    await db.sql.run(schemaMetaDdl);
    await db.sql.run('CREATE TABLE memberships (user_id TEXT NOT NULL, org_id TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (user_id, org_id))');
    await db.sql.batch(globalSchemaPlan(1, true, 20).map((s) => [s, []]));
  });
  afterEach(() => db?.close());

  const church = () =>
    db.sql.batch([
      ["INSERT INTO orgs VALUES ('church', 'Lilla Kyrkan', 1)", []],
      ["INSERT INTO users (id, name, email, created_at, super_admin) VALUES ('anna', 'Anna', 'anna@x.se', 1, 1), ('bo', 'Bo', NULL, 2, 0)", []],
      ["INSERT INTO memberships VALUES ('anna', 'church', 'admin'), ('bo', 'church', 'user')", []],
      ["INSERT INTO user_logins (provider, subject, user_id, created_at, last_used_at) VALUES ('google', 'google-anna', 'anna', 1, 5)", []],
      ["INSERT INTO sessions (id, token_hash, user_id, org_id, device_name, created_at, last_used_at) VALUES ('s1', 'hash', 'anna', 'church', 'Mac', 1, 1)", []],
      ["INSERT INTO kiosks (id, org_id, name, created_by, created_at, last_used_at, room_id) VALUES ('k1', 'church', 'Foajén', 'anna', 1, 1, 'r1')", []],
      ["INSERT INTO audit_log VALUES ('l1', 1, 'anna', 'mcp-on', 'bo', 'church', NULL)", []],
    ]);

  it('gets the two tables, empty, when it is empty', async () => {
    await migrateGlobal(db.sql);

    expect(await version(db.sql)).toBe(21);
    expect(await rows(db.sql)).toMatchObject({ new_features: [], new_feature_targets: [] });
  });

  it('keeps every row it had', async () => {
    await church();
    const before = await rows(db.sql);

    await migrateGlobal(db.sql);

    expect(await version(db.sql)).toBe(21);
    expect(await rows(db.sql)).toEqual({ ...before, new_features: [], new_feature_targets: [] });
  });

  it('has the same new tables as a new database', async () => {
    const fresh = await emptyGlobal(adapter);

    await migrateGlobal(db.sql);
    await migrateGlobal(fresh.sql);

    expect(await newTables(db.sql)).toHaveLength(2);
    expect(await newTables(db.sql)).toEqual(await newTables(fresh.sql));
    await fresh.close();
  });

  it('is left at version 20, whole, when it is stopped between the two tables, and is migrated the next time', async () => {
    await church();
    // An index with the second table's name stops the second statement, when the first has run.
    await db.sql.run('CREATE INDEX new_feature_targets ON orgs (name)');
    const before = await rows(db.sql);

    await expect(migrateGlobal(db.sql)).rejects.toThrow();
    const stopped = { version: await version(db.sql), rows: await rows(db.sql) };
    await db.sql.run('DROP INDEX new_feature_targets');
    await migrateGlobal(db.sql);

    expect(stopped).toEqual({ version: 20, rows: before });
    expect(await version(db.sql)).toBe(21);
    expect(await rows(db.sql)).toEqual({ ...before, new_features: [], new_feature_targets: [] });
  });

  it('keeps the choices when its steps are run a second time', async () => {
    await migrateGlobal(db.sql);
    await db.sql.run("INSERT INTO new_features VALUES ('singingFish', 1, 5)");
    await db.sql.run("INSERT INTO new_feature_targets VALUES ('singingFish', 'org', 'church', NULL)");
    const before = await rows(db.sql);

    await db.sql.batch(globalSchemaPlan(20, true).map((s) => [s, []]));
    await migrateGlobal(db.sql);

    expect(await rows(db.sql)).toEqual(before);
  });

  it('is migrated by two servers at once', async () => {
    await church();
    const before = await rows(db.sql);

    await Promise.all([migrateGlobal(db.sql), migrateGlobal(db.sql)]);

    expect(await version(db.sql)).toBe(21);
    expect(await rows(db.sql)).toEqual({ ...before, new_features: [], new_feature_targets: [] });
  });
});
