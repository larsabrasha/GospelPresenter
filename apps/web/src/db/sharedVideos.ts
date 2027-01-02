// Before issue 161 every account and organisation of a device kept its videos in one folder, `videos`. This moves each
// file there to the databases that name it in `video_files`: copied to all but the last, moved to that one; a file no
// database of the device names is deleted, as nothing can find it. Then the folder goes. It can stop anywhere and go on
// at the next run: a file leaves the folder only once every database that names it has it, and until then it is played
// and counted from there (videoFolders.ts, videoFiles.ts), so nothing is fetched again.
import { folderNamed, sizesIn, type FileHandle } from './videoFiles.ts';
import { moveFile, SHARED_FOLDER, unlessPlayed, videoFolder } from './videoFolders.ts';

const COPY_BYTES = 8 * 1024 * 1024;

/** The files that could not be copied or moved (a full disk): left in the shared folder until the app's next start. */
const failed = new Set<string>();

/** The databases on this device: one file for each account and organisation (`dbFileName`). */
async function databases(): Promise<string[]> {
  const root = await navigator.storage.getDirectory();
  const files: string[] = [];
  for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) if (/^gp-.*\.db$/.test(name)) files.push(name);
  return files;
}

/**
 * Moves what is in the shared folder. `named` gives the videos each database names, or null when one of them cannot be
 * read now: then nothing is moved, as its videos would be taken for no one's. `mayMove` is asked before each change.
 */
export async function moveSharedVideos(named: (dbFiles: string[]) => Promise<Map<string, ReadonlySet<string>> | null>, mayMove: () => Promise<boolean>): Promise<void> {
  const shared = await folderNamed(SHARED_FOLDER);
  if (!shared || !(await mayMove())) return;
  // One window of the device at a time; the others leave it to that one.
  await navigator.locks.request('gp-shared-videos', { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    const files = [...(await sizesIn(shared))].filter(([name]) => !failed.has(name));
    const names = files.length ? await named(await databases()) : new Map<string, ReadonlySet<string>>();
    if (!names) return;
    for (const [name, size] of files) {
      const owners = [...names].filter(([, hashes]) => hashes.has(hashOf(name))).map(([dbFile]) => videoFolder(dbFile));
      await giveTo(owners, shared, name, size, mayMove).catch(() => failed.add(name));
    }
    // Refused while there is anything left in it.
    await (await navigator.storage.getDirectory()).removeEntry(SHARED_FOLDER).catch(() => undefined);
  });
}

const hashOf = (name: string) => name.replace(/\.part$/, '');

/** Gives a file of the shared folder to the `owners` that lack it, and has it gone from there. */
async function giveTo(owners: string[], shared: FileSystemDirectoryHandle, name: string, size: number, mayMove: () => Promise<boolean>) {
  const lacking: FileSystemDirectoryHandle[] = [];
  for (const owner of owners) {
    const dir = (await folderNamed(owner, true))!;
    const own = await sizesIn(dir);
    // A part of a video is of no use to one that has it whole, or has begun a part of its own.
    const has = name === hashOf(name) ? own.get(name) === size : own.has(name) || own.has(hashOf(name));
    if (!has) lacking.push(dir);
  }
  const handle = (await shared.getFileHandle(name)) as FileHandle;
  for (const dir of lacking.slice(1)) await copyFile(await handle.getFile(), dir, name);
  if (!(await mayMove())) return;
  await unlessPlayed(hashOf(name), () => (lacking[0] ? moveFile(handle, shared, lacking[0], name) : shared.removeEntry(name)));
}

/** Copies a file to `dir`, beside its place until all of it is there, so what has its name is never a piece of it. */
async function copyFile(file: File, dir: FileSystemDirectoryHandle, name: string) {
  // The database writes to the same disk meanwhile: a copy that would leave little room for it is not begun.
  const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
  if (quota - usage < 2 * file.size) throw new Error('little room left on the disk');
  const handle = (await dir.getFileHandle(`${name}.copy`, { create: true })) as FileHandle;
  const copy = await handle.createSyncAccessHandle();
  try {
    copy.truncate(0);
    for (let at = 0; at < file.size; at += COPY_BYTES) {
      const part = new Uint8Array(await file.slice(at, at + COPY_BYTES).arrayBuffer());
      if (copy.write(part, { at }) !== part.length) throw new Error('the disk is full');
    }
    copy.flush();
  } catch (e) {
    copy.close();
    await dir.removeEntry(`${name}.copy`).catch(() => undefined);
    throw e;
  }
  copy.close();
  await moveFile(handle, dir, dir, name);
}
