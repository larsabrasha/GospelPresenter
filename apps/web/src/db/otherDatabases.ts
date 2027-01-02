// What the device's other databases (another account's, or another organisation's) keep of videos, read while the videos
// all of them shared are moved to where they belong (sharedVideos.ts). In a SQLite of its own, beside the worker's: one
// connection that waits for a file another window holds makes every other of the same SQLite wait too.
import SQLiteESMFactory from '@journeyapps/wa-sqlite/dist/wa-sqlite.mjs';
import wasmUrl from '@journeyapps/wa-sqlite/dist/wa-sqlite.wasm?url';
import * as SQLite from '@journeyapps/wa-sqlite';
import { OPFSCoopSyncVFS } from '@journeyapps/wa-sqlite/src/examples/OPFSCoopSyncVFS.js';
import { waSqliteConnection } from '@gp/sync/wa-sqlite-api';

/** How long a database another window holds is waited for. A window out of sight lets go of its own at once (letGo.ts). */
const WAIT_MS = 5_000;

let opened: Promise<SQLiteAPI> | undefined;
async function open(): Promise<SQLiteAPI> {
  const module = await SQLiteESMFactory({ locateFile: () => wasmUrl });
  const sqlite3 = SQLite.Factory(module);
  sqlite3.vfs_register((await OPFSCoopSyncVFS.create('others', module)) as never, true);
  return sqlite3;
}

/** The videos the database names; none in one from before videos were kept, or one that is no database any more. */
async function namedIn(sqlite3: SQLiteAPI, file: string): Promise<Set<string>> {
  const db = waSqliteConnection(sqlite3, await sqlite3.open_v2(file));
  try {
    const { rows: tables } = await db.query("SELECT 1 FROM sqlite_master WHERE name = 'video_files'");
    return new Set(tables.length ? (await db.query('SELECT hash FROM video_files')).rows.map(([hash]) => String(hash)) : []);
  } catch (e) {
    const { code } = e as { code?: number };
    if (code === SQLite.SQLITE_CORRUPT || code === SQLite.SQLITE_NOTADB) return new Set();
    throw e;
  } finally {
    await db.close();
  }
}

async function readAll(files: string[]): Promise<Map<string, ReadonlySet<string>>> {
  const sqlite3 = await (opened ??= open());
  const named = new Map<string, ReadonlySet<string>>();
  for (const file of files) named.set(file, await namedIn(sqlite3, file));
  return named;
}

let reading: Promise<Map<string, ReadonlySet<string>> | null> | null = null;
/** The videos each of the databases names, or null when one of them cannot be read now: asked for again at the next run. */
export function videosOfOthers(files: string[]): Promise<Map<string, ReadonlySet<string>> | null> {
  // One that is still waited for from before is not asked for twice.
  if (reading) return Promise.resolve(null);
  reading = readAll(files)
    .catch(() => null)
    .finally(() => (reading = null));
  return Promise.race([reading, new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS))]);
}
