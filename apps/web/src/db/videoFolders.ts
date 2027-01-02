// Where the videos kept whole on this device are: files in the browser's private storage (OPFS), in a folder of their
// own for each database, so an account or organisation that cleans up never takes another's (issue 161). A page that has
// a video in a player holds it, and the worker neither drops nor moves a file held: a player whose file is gone plays
// what it has read and then stands still, and cannot seek (tried in Chromium). docs/media-and-files.md, "Videos kept whole".
import type { Session } from './protocol.ts';
import { dbFileName } from './share.ts';

/** The one folder every account and organisation shared before: only read and emptied now (sharedVideos.ts). */
export const SHARED_FOLDER = 'videos';

/** The folder of the database in `dbFile`, beside it: `gp-<account>-<organisation>.videos`. */
export const videoFolder = (dbFile: string) => dbFile.replace(/\.db$/, '.videos');

/** Moves a file to `dir` as `name`, in place of any there. */
export async function moveFile(file: FileSystemFileHandle, from: FileSystemDirectoryHandle, dir: FileSystemDirectoryHandle, name: string) {
  const handle = file as FileSystemFileHandle & { move?(dir: FileSystemDirectoryHandle, name: string): Promise<void> };
  if (handle.move) return handle.move(dir, name);
  // No moving here: copy it over, a part at a time (an older browser). The copy shows once it is whole.
  const old = file.name;
  const target = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await (await file.getFile()).stream().pipeTo(target);
  await from.removeEntry(old);
}

const lockName = (hash: string) => `gp-video:${hash}`;

/** The page has the video in a player until the result is called: its file stays where it is. */
export function holdVideo(hash: string): () => void {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  // Without Web Locks (not a secure context) there is no private storage either, and so no file to hold.
  void navigator.locks?.request(lockName(hash), { mode: 'shared' }, () => released).catch(() => undefined);
  return release;
}

/** Runs `change` on the video's file, unless a player of any window here has it: then false, and the next run tries again. */
export function unlessPlayed(hash: string, change: () => Promise<unknown>): Promise<boolean> {
  return navigator.locks.request(lockName(hash), { ifAvailable: true }, async (lock) => {
    if (lock) await change();
    return lock !== null;
  });
}

/** The folders this page's videos are in: its database's own, then the one shared before. None until it is known whose page it is. */
let folders: string[] = [];

/** Tells this page whose videos it plays, for its lifetime: another tab may switch organisation meanwhile. */
export function playVideosOf(session: Pick<Session, 'userId' | 'orgId'>) {
  folders = [videoFolder(dbFileName(session)), SHARED_FOLDER];
}

/** Object URLs of videos kept here: a file's URL reads from the disk, so it holds no copy in memory. It is the file's as it was there then. */
const urls = new Map<string, { url: string; folder: string; modified: number }>();

/** A video kept whole on this device, as what a <video src> plays offline; null when it is not here. Hold it first (`holdVideo`). */
export async function keptVideoUrl(hash: string): Promise<string | null> {
  const known = urls.get(hash);
  try {
    // After the hold asked for before this, and so after a move under way.
    await navigator.locks?.request(lockName(hash), { mode: 'shared' }, () => undefined);
    for (const folder of folders) {
      const file = await fileIn(folder, hash);
      if (!file?.size) continue;
      if (known?.folder === folder && known.modified === file.lastModified) return known.url;
      const url = URL.createObjectURL(file);
      urls.set(hash, { url, folder, modified: file.lastModified });
      if (known) URL.revokeObjectURL(known.url);
      return url;
    }
  } catch {
    // No private storage here: nothing is kept.
  }
  if (known) URL.revokeObjectURL(known.url);
  urls.delete(hash);
  return null;
}

async function fileIn(folder: string, name: string): Promise<File | null> {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder);
    return await (await dir.getFileHandle(name)).getFile();
  } catch {
    return null;
  }
}
