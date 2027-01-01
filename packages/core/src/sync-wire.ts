// A device's requests to the server as JSON text, read from its queue and its cookie (ADR 0008; ported back from
// crates/gp-core/src/sync_wire.rs); when each is sent is the sync driver's (sync-driver.ts).
import type { RunSql } from './views/sql.ts';
import { SCHEMA_VERSION } from './org-schema.ts';
import { PUSH_BATCH } from './protocol.ts';

/** The common fields of a request, before its own: `"protocol":1,"schemaVersion":27,"clientId":"…"`. */
async function head(sql: RunSql, protocol: number): Promise<string> {
  const [row] = await sql('SELECT client_id FROM _sync_meta', []);
  return `"protocol":${protocol},"schemaVersion":${SCHEMA_VERSION},"clientId":${JSON.stringify(row ? String(row[0] ?? '') : '')}`;
}

/**
 * A push of the queue, oldest first, or of its first `limit` (what the shell's uploads let go now), after id `after`
 * (what this run's pushes have had taken), at most PUSH_BATCH; null when there is nothing to send, and whether changes
 * were left out. Each change's arguments go as the text queued, unchanged.
 */
export async function pushBody(sql: RunSql, protocol: number, limit: number | null, after: number): Promise<{ body: string; more: boolean } | null> {
  // One past the batch read, to know whether any is left out; LIMIT -1 is SQLite's "no limit".
  const left = await sql('SELECT id, name, v, args FROM (SELECT id, name, v, args FROM _mutation ORDER BY id LIMIT ?) WHERE id > ? ORDER BY id LIMIT ?', [limit ?? -1, after, PUSH_BATCH + 1]);
  const changes = left.slice(0, PUSH_BATCH).map((m) => `{"id":${Number(m[0])},"name":${JSON.stringify(String(m[1]))},"v":${Number(m[2])},"args":${String(m[3])}}`);
  if (!changes.length) return null;
  return { body: `{${await head(sql, protocol)},"mutations":[${changes.join(',')}]}`, more: left.length > PUSH_BATCH };
}

/** A pull from the device's cookie, or from `cookie` for the page after one that said `more`. */
export async function pullBody(sql: RunSql, protocol: number, cookie: unknown): Promise<string> {
  const [meta] = await sql('SELECT cookie, last_mutation_id FROM _sync_meta', []);
  const from = cookie === undefined ? (meta ? meta[0] : null) : cookie;
  return `{${await head(sql, protocol)},"cookie":${JSON.stringify(from ?? null)},"lastMutationId":${meta ? Number(meta[1]) : 0}}`;
}
