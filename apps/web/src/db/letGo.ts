// A tab out of sight lets go of its database file, so another tab of the device can open it (Lars, 2026-12-15: a new
// tab stayed on "Laddar…" while another was open). OPFSCoopSyncVFS keeps the file's access handles until another tab
// asks for them, and the tab that holds them hands them over when it next has nothing running. A tab the browser has
// suspended in the background (Safari, and Chrome's frozen tabs) runs nothing, so it never answers, and the new tab
// waited for ever. While hidden, this tab hands the file back after each use, as if another tab had asked: whatever it
// does in the background (a sync, a presentation's files) takes the handles again for that moment only.
import { SQLITE_LOCK_NONE } from '@journeyapps/wa-sqlite';

/** The VFS's own fields this reads and sets: OPFSCoopSyncVFS.js of @journeyapps/wa-sqlite 2.0.11, pinned exactly. */
interface CoopFile {
  persistentFile?: { isFileLocked: boolean; isHandleRequested: boolean; handleLockReleaser: unknown } | null;
}
interface CoopVfs {
  mapIdToFile: Map<number, CoopFile>;
  jUnlock(fileId: number, lockType: number): number;
}

let away = false;
let vfs: CoopVfs | undefined;

/** Has `opfs` (an OPFSCoopSyncVFS) let go of the file at the end of each use while the tab is away. */
export function letGoWhileAway(opfs: unknown): void {
  const v = (vfs = opfs as CoopVfs);
  const unlock = v.jUnlock.bind(v);
  v.jUnlock = (fileId, lockType) => {
    const file = v.mapIdToFile.get(fileId)?.persistentFile;
    // The VFS lets go once this call has returned and nothing has locked the file again.
    if (away && lockType === SQLITE_LOCK_NONE && file) file.isHandleRequested = true;
    return unlock(fileId, lockType);
  };
}

/**
 * The tab went out of sight (`on`) or came back. Going away, a file held and not in use is let go at once, by one
 * read through `touch`, whose end lets go as each use does; coming back, the next use takes the file again.
 */
export function setAway(on: boolean, touch: () => Promise<unknown>): void {
  away = on;
  const idle = [...(vfs?.mapIdToFile.values() ?? [])].some((f) => f.persistentFile?.handleLockReleaser && !f.persistentFile.isFileLocked);
  if (on && idle) void touch().catch(() => undefined);
}
