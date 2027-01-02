// When the videos kept whole here are fetched, dropped and moved, in the database's worker: one run at a time, outside the
// imports' queue, as a video takes long.
import type { MediaPolicy, SyncClient } from '@gp/sync/client';
import { videosOfOthers } from './otherDatabases.ts';
import { moveSharedVideos } from './sharedVideos.ts';
import { checkVideos, keepVideos } from './videoFiles.ts';
import { videoFolder } from './videoFolders.ts';

/** Held by every database worker that holds the videos it plays (`holdVideo`), for its lifetime. */
const HOLDS_VIDEOS = 'gp-holds-videos';

/**
 * Whether a tab of the device still runs a build from before issue 161, which plays from the shared folder without
 * holding the file: seen by the lock its SQLite has (OPFSCoopSyncVFS's `.ahp-…`), with no HOLDS_VIDEOS beside it.
 */
async function olderTabOpen(): Promise<boolean> {
  const { held = [] } = await navigator.locks.query();
  const holding = new Set(held.filter((l) => l.name === HOLDS_VIDEOS).map((l) => l.clientId));
  return held.some((l) => l.name?.startsWith('.ahp-') && !holding.has(l.clientId));
}

interface Device {
  client: () => SyncClient;
  /** The database's file, whose folder the videos are in. */
  dbFile: () => string;
  policy: () => MediaPolicy;
  /** The bytes of the cache's limit left for videos nothing keeps. */
  room: () => number;
  get: (hash: string, offset: number) => Promise<Response>;
  changed: () => void;
  /** Whether this window is known to present nothing: an output opened by an older build holds no file either. */
  idle: () => boolean;
  failed: (e: unknown) => void;
}

/** Before the worker opens its database, so that no other takes it for an older build's. */
export function videoRuns(d: Device) {
  void navigator.locks?.request(HOLDS_VIDEOS, { mode: 'shared' }, () => new Promise(() => {})).catch(() => undefined);
  const folder = () => videoFolder(d.dbFile());
  let run: Promise<void> | null = null;
  let again = false;

  const move = () =>
    moveSharedVideos(
      async (dbFiles) => {
        const others = dbFiles.filter((f) => f !== d.dbFile());
        const named = others.length ? await videosOfOthers(others) : new Map<string, ReadonlySet<string>>();
        const own = (await d.client().query('SELECT hash FROM video_files')) as { hash: string }[];
        return named && new Map([...named, [d.dbFile(), new Set(own.map((r) => r.hash))]]);
      },
      async () => d.idle() && !(await olderTabOpen()),
    );

  /**
   * Moves what is still in the folder shared before, fetches the whole videos of the presentations kept offline here
   * and drops the ones nothing keeps. A run asked for meanwhile follows it.
   */
  function sync(): void {
    if (run) {
      again = true;
      return;
    }
    run = move()
      .catch(d.failed)
      .then(() => keepVideos(d.client(), folder(), d.policy(), d.room(), d.get, d.changed))
      .then(() => undefined)
      .catch(d.failed) // offline: the next change or poll goes on from where this stopped
      .finally(() => {
        run = null;
        if (again) {
          again = false;
          sync();
        }
      });
  }

  /** Drops every video nothing wants now, after the run under way, and any it asked for. */
  async function clear(): Promise<void> {
    for (let under = run; under; under = run) await under;
    await keepVideos(d.client(), folder(), d.policy(), 0, d.get, d.changed, Date.now, false).catch(() => undefined);
  }

  /** Before a page shows what is here: that `video_files` says what the folder holds. */
  const check = () => checkVideos(d.client(), folder()).catch(d.failed);

  return { sync, clear, check };
}
