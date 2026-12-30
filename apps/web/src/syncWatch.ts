import { safePath, syncStall, type Stall, type StallReport } from '@gp/core';
import type { DbStatus } from './db/protocol.ts';
import { sendReport } from './errorQueue.ts';
import { appCommit } from './version.ts';

// Tells the server's log when this device's sync has stood still too long, and when it works again (docs/cloudflare.md,
// "Logs"): the core's rule (sync-stall.ts), asked once a minute. Offline the report waits as an error's does
// (errorQueue.ts); it is none of the errors a page may send.

const EVERY_MS = 60_000;
/** When this device last told of a stop, for all its tabs. */
const TOLD_KEY = 'gp.syncStallTold';

function lastTold(): number | null {
  try {
    return Number(localStorage.getItem(TOLD_KEY)) || null;
  } catch {
    return null;
  }
}

function tell({ kind, cause, minutes, pending }: StallReport, at: number) {
  try {
    if (kind === 'sync-stalled') localStorage.setItem(TOLD_KEY, String(at));
  } catch {
    // no storage: each tab counts for itself
  }
  sendReport({ kind, message: `${kind}: ${cause}`, stack: null, where: safePath(location.pathname), version: appCommit(), numbers: { minutes, pending } });
}

/** Watches the sync for as long as the page lives; `status` asks the database's worker. */
export function watchSync(status: () => Promise<DbStatus>) {
  let stall: Stall | null = null;
  let asking = false;
  const look = async () => {
    if (asking) return; // a worker that answers late: that minute is the next look's
    asking = true;
    try {
      const s = await status();
      const at = Date.now();
      const next = syncStall(stall, { ...s, at, signedOut: s.authError !== null }, lastTold());
      stall = next.stall;
      if (next.report) tell(next.report, at);
    } catch {
      // The worker is gone: told as an error of its own (db/db.ts).
    } finally {
      asking = false;
    }
  };
  setInterval(() => void look(), EVERY_MS);
}
