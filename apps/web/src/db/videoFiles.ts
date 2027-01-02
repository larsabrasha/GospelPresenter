// Videos kept whole on this device, for the presentations kept offline here (TODO.md "Video, and which
// files a device fetches"). A video can be 2 GB, more than a database row holds, so the file goes in the
// browser's private storage (OPFS), `{hash}` in the database's own folder (videoFolders.ts), written as
// `{hash}.part` and renamed once its hash is checked; `video_files` records each one and how much of it is here, for the
// pages' progress. Run in the database worker, the one place with OPFS's synchronous file handles.
import { Sha256 } from '@gp/core';
import { videosToDrop, wantedVideos, type KeptVideo, type MediaPolicy, type SyncClient } from '@gp/sync/client';
import { moveFile, SHARED_FOLDER, unlessPlayed } from './videoFolders.ts';

/** How often the progress is written while a video comes: every 8 MiB. */
const NOTE_EVERY = 8 * 1024 * 1024;

/** OPFS's synchronous file handle, as far as this needs it (in workers only). */
interface SyncHandle {
  read(buffer: Uint8Array, opts: { at: number }): number;
  write(buffer: Uint8Array, opts: { at: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}
export type FileHandle = FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncHandle> };

/**
 * A folder of the private storage; null when it is not there and is not to be made. One that cannot be read now is not
 * taken for gone: it throws, before any row or file goes for want of what is in it.
 */
export async function folderNamed(name: string, create = false): Promise<FileSystemDirectoryHandle | null> {
  const root = await navigator.storage.getDirectory();
  try {
    return await root.getDirectoryHandle(name, { create });
  } catch (e) {
    if (!create && (e as Error).name === 'NotFoundError') return null;
    throw e;
  }
}

/** What is in a folder: each file's size by its name. */
export async function sizesIn(dir: FileSystemDirectoryHandle | null): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  // `entries()` is missing from TypeScript's DOM types for a directory handle.
  const entries = dir ? (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries() : [];
  for await (const [name, entry] of entries) {
    if (entry.kind !== 'file') continue;
    try {
      sizes.set(name, (await (entry as FileSystemFileHandle).getFile()).size);
    } catch (e) {
      if ((e as Error).name === 'NotFoundError') continue; // moved or dropped meanwhile
      // A whole video that cannot be looked at is not taken for gone; a part may be held by the window that fetches it.
      if (!name.includes('.')) throw e;
      sizes.set(name, 0);
    }
  }
  return sizes;
}

async function remove(dir: FileSystemDirectoryHandle, name: string) {
  await dir.removeEntry(name).catch(() => undefined);
}

const keptVideos = async (client: SyncClient): Promise<KeptVideo[]> =>
  ((await client.query('SELECT hash, size, received, used_at FROM video_files')) as { hash: string; size: number; received: number; used_at: number }[]).map((r) => ({
    hash: r.hash,
    size: Number(r.size),
    received: Number(r.received),
    usedAt: Number(r.used_at),
  }));

/**
 * Has `video_files` say what is here: a video whose file is gone is not whole, so the pages do not say it is and it is
 * fetched again; one whose file is whole is, though the app closed before it was noted. True when something was wrong.
 */
export async function checkVideos(client: SyncClient, folder: string): Promise<boolean> {
  const rows = await keptVideos(client);
  if (!rows.length) return false;
  // The folder shared before first: a file moved from it meanwhile is then seen in the database's own.
  const shared = await sizesIn(await folderNamed(SHARED_FOLDER));
  const own = await sizesIn(await folderNamed(folder));
  const writes = rows.flatMap(({ hash, size, received }) => {
    const whole = own.get(hash) === size || shared.get(hash) === size;
    const part = own.get(`${hash}.part`) ?? shared.get(`${hash}.part`);
    if (whole === received >= size && (whole || part !== undefined)) return [];
    if (!whole && part === undefined) return [{ sql: 'DELETE FROM video_files WHERE hash = ?', params: [hash] }];
    return [{ sql: 'UPDATE video_files SET received = ? WHERE hash = ?', params: [whole ? size : Math.min(part!, size - 1), hash] }];
  });
  if (writes.length) await client.localWrite(writes);
  return writes.length > 0;
}

export interface VideoKeeping {
  /** Videos made whole this time. */
  kept: string[];
  /** Video files dropped: no longer kept, and over the budget, or no longer anyone's. */
  dropped: string[];
}

/**
 * Fetches, a range at a time, the videos of the presentations kept offline that this device does not have
 * whole yet, going on from what an earlier try left; then drops the files nothing keeps, as cache within
 * `room` (what the blobs' cache left of the budget), all in the database's own `folder`. `get` fetches the video from
 * `offset` (HTTP Range). `changed` is told after every step, for the progress the pages show.
 */
export async function keepVideos(
  client: SyncClient,
  folder: string,
  policy: MediaPolicy,
  room: number,
  get: (hash: string, offset: number) => Promise<Response>,
  changed: () => void,
  now = Date.now,
  fetchMissing = true,
): Promise<VideoKeeping> {
  const result: VideoKeeping = { kept: [], dropped: [] };
  if (await checkVideos(client, folder)) changed();
  const wanted = await wantedVideos(client, policy);
  const dir = (await folderNamed(folder, true))!;
  for (const v of fetchMissing ? wanted : []) {
    const [row] = (await client.query('SELECT received FROM video_files WHERE hash = ?', [v.hash])) as { received: number }[];
    if (row && Number(row.received) >= v.size) {
      await client.localWrite([{ sql: 'UPDATE video_files SET used_at = ? WHERE hash = ?', params: [now(), v.hash] }]);
      continue;
    }
    if (await fetchVideo(client, dir, v, get, changed, now)) result.kept.push(v.hash);
  }
  const files = await keptVideos(client);
  // A video nobody has any more (purged) goes whatever the budget.
  const known = new Set(((await client.query('SELECT hash FROM videos')) as { hash: string }[]).map((r) => r.hash));
  const drop = new Set([...files.filter((f) => !known.has(f.hash)).map((f) => f.hash), ...videosToDrop(files, new Set(wanted.map((v) => v.hash)), room)]);
  for (const hash of drop) {
    const gone = await unlessPlayed(hash, async () => {
      await remove(dir, hash);
      await remove(dir, `${hash}.part`);
    });
    if (!gone) continue; // someone is watching it: it goes another time
    await client.localWrite([{ sql: 'DELETE FROM video_files WHERE hash = ?', params: [hash] }]);
    result.dropped.push(hash);
  }
  if (result.dropped.length) changed();
  await removeUnnamed(dir, new Set(files.map((f) => f.hash).filter((h) => !result.dropped.includes(h))));
  return result;
}

/** Removes the files no row names (a row lost to a reset), as nothing can find them, and what an interrupted fetch or move left. */
async function removeUnnamed(dir: FileSystemDirectoryHandle, rows: ReadonlySet<string>) {
  const moving = (await folderNamed(SHARED_FOLDER)) !== null;
  const names = [...(await sizesIn(dir)).keys()];
  for (const name of names) {
    const hash = name.split('.')[0]!;
    // A copy is written beside the file it becomes (sharedVideos.ts): one left is written over while there is anything to move.
    const left = name.endsWith('.copy') ? !moving : name !== hash && names.includes(hash);
    if (!rows.has(hash) || left) await unlessPlayed(hash, () => remove(dir, name));
  }
}

/** Fetches one video into `{hash}.part`, from where it was, checks its hash and renames it. True when it is whole. */
async function fetchVideo(
  client: SyncClient,
  dir: FileSystemDirectoryHandle,
  v: { hash: string; size: number },
  get: (hash: string, offset: number) => Promise<Response>,
  changed: () => void,
  now: () => number,
): Promise<boolean> {
  const handle = (await dir.getFileHandle(`${v.hash}.part`, { create: true })) as FileHandle;
  let file: SyncHandle;
  try {
    file = await handle.createSyncAccessHandle();
  } catch {
    return false; // another window of this device is fetching it
  }
  const note = async (received: number) => {
    // Never the whole size before the hash is checked: whole means checked.
    await client.localWrite([
      {
        sql: `INSERT INTO video_files (hash, size, received, used_at) VALUES (?, ?, ?, ?)
              ON CONFLICT (hash) DO UPDATE SET size = excluded.size, received = excluded.received, used_at = excluded.used_at`,
        params: [v.hash, v.size, received, now()],
      },
    ]);
    changed();
  };
  let whole = false;
  try {
    // What an earlier try left is hashed again, so the hash covers the whole file.
    let hash = new Sha256();
    let at = Math.min(file.getSize(), v.size);
    file.truncate(at);
    const buffer = new Uint8Array(NOTE_EVERY);
    for (let read = 0; read < at; ) {
      const n = file.read(buffer.subarray(0, Math.min(buffer.length, at - read)), { at: read });
      if (n <= 0) break;
      hash.update(buffer.subarray(0, n));
      read += n;
    }
    await note(Math.min(at, v.size - 1));
    if (at < v.size) {
      const res = await get(v.hash, at);
      // A 200 for a range asked for means the server sent it all: start over.
      if (res.status === 200 && at > 0) {
        file.truncate(0);
        at = 0;
        hash = new Sha256();
      } else if (!res.ok) return false;
      const reader = res.body!.getReader();
      let noted = at;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        file.write(value, { at });
        hash.update(value);
        at += value.length;
        if (at - noted >= NOTE_EVERY) {
          await note(Math.min(at, v.size - 1));
          noted = at;
        }
      }
    }
    file.flush();
    if (at !== v.size || hash.hex() !== v.hash) {
      // Not this video: it goes, and is fetched again from the start next time.
      file.truncate(0);
      await note(0);
      return false;
    }
    whole = true;
  } catch {
    return false; // the network went: the next try goes on from here
  } finally {
    file.close();
  }
  if (!whole) return false;
  await moveFile(handle, dir, dir, v.hash);
  await note(v.size);
  return true;
}
