// A database that would not open, in the log (docs/cloudflare.md, "Logs"): an organisation's or the global one, the
// version it stands at and the one the server wanted. The error goes on, so nothing is served from a database half
// made, but only with its code: a platform writes an error that nothing caught with its text.
import { SCHEMA_VERSION, safeError } from '@gp/core';
import type { GlobalSql } from './global/index.ts';
import { GLOBAL_SCHEMA_VERSION, migrateGlobal } from './global/index.ts';
import { plainError, type Log } from './server-log.ts';

const VERSION = 'SELECT version FROM _schema WHERE one = 1';

/** The version as a number, null for a database that cannot say. */
const known = (v: unknown) => (Number.isSafeInteger(v) ? (v as number) : null);

/**
 * `open`, which makes an organisation's store: its migration, its triggers and its first labels, since a failure in any
 * of them stops the organisation as surely. `version` reads its database when `open` failed: what was rolled back is
 * told by `from` below `to`, and what failed after the migration by the two alike.
 */
export function openedOrg<T>(log: Log, orgId: string | null, version: (sql: string) => unknown, open: () => T): T {
  try {
    return open();
  } catch (e) {
    let from: number | null = null;
    try {
      from = known(version(VERSION));
    } catch {
      // Too broken to say.
    }
    log({ event: 'migration-failed', scope: 'org', orgId, from, to: SCHEMA_VERSION, ...safeError(e) });
    throw plainError(e);
  }
}

/** The global database that `open` opens, brought to this server's version, a failure logged the same way. */
export async function openedGlobal(log: Log, open: () => GlobalSql): Promise<GlobalSql> {
  let sql: GlobalSql | undefined;
  try {
    sql = open();
    await migrateGlobal(sql);
    return sql;
  } catch (e) {
    let from: number | null = null;
    try {
      from = known((await sql?.all(VERSION))?.[0]?.version);
    } catch {
      // Too broken to say.
    }
    log({ event: 'migration-failed', scope: 'global', orgId: null, from, to: GLOBAL_SCHEMA_VERSION, ...safeError(e) });
    throw plainError(e);
  }
}
