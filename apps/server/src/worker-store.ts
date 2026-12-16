import { serverChangeBackfill, serverChangeTriggers, serverSyncDdl } from '@gp/core';
import { Core } from '@gp/core/core';
import type { OrgStore } from '@gp/sync/server';
import type { GlobalSql, Row } from './global/index.ts';

/** An organisation's data in its Durable Object's own SQLite (evaluation option (a)). */
export function durableSqliteStore(storage: DurableObjectStorage): OrgStore {
  const rows = (sql: string, params: unknown[]) => [...storage.sql.exec(sql, ...params).raw()];
  const core = new Core();
  // The schema's migration, in one transaction: a refused database is left as it was.
  storage.transactionSync(() => core.runSync('migrateOrgSchema', rows));
  for (const s of [...serverSyncDdl, ...serverChangeTriggers(), ...serverChangeBackfill()]) storage.sql.exec(s).toArray();
  // After the change triggers, so the default labels sync like any change (SONG-R47).
  core.runSync('seedLabels', rows);
  return {
    query: (sql, params = []) => storage.sql.exec(sql, ...params).toArray() as Record<string, unknown>[],
    rows,
    core,
    // DO SQLite refuses BEGIN/COMMIT from sql.exec, and transactionSync() cannot
    // wait for an async mutator. The async storage.transaction() can: it runs
    // the closure as an explicit transaction and rolls back if it throws.
    transaction: (fn) => storage.transaction(() => fn()),
  };
}

/** The global tables' SQL against D1. */
export function d1Sql(db: D1Database): GlobalSql {
  return {
    all: async (sql, params = []) => (await db.prepare(sql).bind(...params).all<Row>()).results,
    run: async (sql, params = []) => (await db.prepare(sql).bind(...params).run()).meta.changes,
    batch: async (statements) => (await db.batch(statements.map(([sql, params]) => db.prepare(sql).bind(...params)))).map((r) => r.meta.changes),
  };
}
