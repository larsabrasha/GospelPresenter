// SQLite on Node: a file opened by either driver, and an organisation's store and the global tables on it.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import type BetterSqlite3 from 'better-sqlite3';
import { serverChangeBackfill, serverChangeTriggers, serverSyncDdl } from '@gp/core';
import { Core } from '@gp/core/core';
import type { OrgStore } from '@gp/sync/server';
import type { GlobalSql } from './global/index.ts';
import { openedGlobal, openedOrg } from './migration-log.ts';
import type { Log } from './server-log.ts';

const require = createRequire(import.meta.url);

export type NodeDriver = 'better-sqlite3' | 'node:sqlite';

/** A synchronous SQLite connection, whichever driver opened it. */
export interface SqliteFile {
  query(sql: string, params?: unknown[]): Record<string, unknown>[];
  /** The same, each row an array in column order. */
  rows(sql: string, params: unknown[]): unknown[][];
  /** Runs one writing statement and returns the number of rows it changed. */
  run(sql: string, params?: unknown[]): number;
  exec(sql: string): void;
  inTransaction(): boolean;
  close(): void;
}

function openBetterSqlite3(file: string): SqliteFile {
  // Loaded lazily, so a node:sqlite build never needs the native module.
  // better-sqlite3 13 is a Node-API addon: the same binary loads in Node 22 and Electron 45.
  const Database = require('better-sqlite3') as typeof BetterSqlite3;
  const db = new Database(file);
  return {
    query(sql, params = []) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.all(...params) as Record<string, unknown>[];
      stmt.run(...params);
      return [];
    },
    rows(sql, params) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.raw(true).all(...params) as unknown[][];
      stmt.run(...params);
      return [];
    },
    run: (sql, params = []) => db.prepare(sql).run(...params).changes,
    exec: (sql) => void db.exec(sql),
    inTransaction: () => db.inTransaction,
    close: () => db.close(),
  };
}

/** Node's built-in node:sqlite (Electron 45 ships Node 24): an option that needs no native module at all. */
function openNodeSqlite(file: string): SqliteFile {
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(file);
  db.exec('PRAGMA foreign_keys = ON'); // better-sqlite3's default; node:sqlite leaves it off
  const rows = (sql: string, params: unknown[]) => {
    const stmt = db.prepare(sql);
    stmt.setReturnArrays(true);
    return stmt.all(...(params as never[])) as unknown as unknown[][];
  };
  return {
    query: (sql, params = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[],
    rows,
    run: (sql, params = []) => Number(db.prepare(sql).run(...(params as never[])).changes),
    exec: (sql) => db.exec(sql),
    inTransaction: () => db.isTransaction,
    close: () => db.close(),
  };
}

export function openSqlite(file: string, driver: NodeDriver): SqliteFile {
  const f = driver === 'node:sqlite' ? openNodeSqlite(file) : openBetterSqlite3(file);
  try {
    f.exec('PRAGMA journal_mode = WAL'); // the first thing read of it: a file that is no database is found here
  } catch (e) {
    f.close();
    throw e;
  }
  return f;
}

/** An organisation's file and its store. One that will not open is logged and closed again: every request tries anew. */
export function openOrgFile(log: Log, orgId: string, path: string, driver: NodeDriver): { file: SqliteFile; store: OrgStore } {
  let file: SqliteFile | undefined;
  try {
    return openedOrg(log, orgId, (sql) => file?.query(sql)[0]?.version, () => {
      file = openSqlite(path, driver);
      return { file, store: nodeOrgStore(file) };
    });
  } catch (e) {
    file?.close();
    throw e;
  }
}

/** The global file and its tables' SQL, the same way. */
export async function openGlobalFile(log: Log, path: string, driver: NodeDriver): Promise<{ file: SqliteFile; sql: GlobalSql }> {
  let file: SqliteFile | undefined;
  try {
    const sql = await openedGlobal(log, () => nodeGlobalSql((file = openSqlite(path, driver))));
    return { file: file!, sql };
  } catch (e) {
    file?.close();
    throw e;
  }
}

/** An organisation's SQLite file as an OrgStore. */
export function nodeOrgStore(f: SqliteFile): OrgStore {
  const core = new Core();
  // The schema's migration, in one transaction: a refused database is left as it was.
  f.exec('BEGIN IMMEDIATE');
  try {
    core.runSync('migrateOrgSchema', f.rows);
    f.exec('COMMIT');
  } catch (e) {
    if (f.inTransaction()) f.exec('ROLLBACK');
    throw e;
  }
  for (const s of [...serverSyncDdl, ...serverChangeTriggers(), ...serverChangeBackfill()]) f.exec(s);
  // After the change triggers, so the default labels sync like any change (SONG-R47).
  core.runSync('seedLabels', f.rows);
  return {
    query: f.query,
    rows: f.rows,
    core,
    // better-sqlite3's own db.transaction() refuses async functions. Instead an
    // explicit BEGIN/COMMIT around the awaited mutator: safe because the
    // caller's SerialQueue lets nothing else touch this connection meanwhile,
    // and the core awaits only this connection's synchronous queries.
    async transaction(fn) {
      f.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        f.exec('COMMIT');
        return result;
      } catch (e) {
        if (f.inTransaction()) f.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

/** The global SQLite file as `GlobalSql`. Every call is synchronous underneath, so a batch cannot interleave with anything. */
export function nodeGlobalSql(f: SqliteFile): GlobalSql {
  return {
    all: async (sql, params) => f.query(sql, params),
    run: async (sql, params) => f.run(sql, params),
    async batch(statements) {
      f.exec('BEGIN IMMEDIATE');
      try {
        const changes = statements.map(([sql, params]) => f.run(sql, params));
        f.exec('COMMIT');
        return changes;
      } catch (e) {
        if (f.inTransaction()) f.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
