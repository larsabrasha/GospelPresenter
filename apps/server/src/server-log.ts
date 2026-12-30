// The server's events, a line of JSON each (docs/cloudflare.md, "Logs"), with a cap: a fault that comes again on every
// request (a database that will not open) writes a few lines and a count, not one line a request.
import { MutationError, safeError } from '@gp/core';

/** Where the server's events go. What they say is built from fixed words and ids (safe-error.ts), never a text. */
export type Log = (event: Record<string, unknown>) => void;

/** `e` as it may leave for a platform that logs what nothing caught with its text: its code and nothing else. */
export const plainError = (e: unknown) => new MutationError(safeError(e).code);

/** Lines of one event, code and organisation in a window; the rest are counted. */
const MOST = 10;
const WINDOW_MS = 10 * 60_000;
/** Kinds of line counted apart; past them the rest share one count, so the memory stays small. */
const KEYS = 200;
const SHARED = '*';

interface Count {
  since: number;
  written: number;
  dropped: number;
  /** What the count is of, for its `log-capped`. */
  of: Record<string, unknown>;
}

/**
 * `write` with at most MOST lines of each event, code and organisation in ten minutes; the first line after a window
 * that dropped any is followed by `log-capped` with how many. Counted in this process's memory: Cloudflare may run the
 * Worker and an organisation's object in several at once, so the real cap is a few times higher. Nothing it does
 * throws: whoever logs goes on whatever becomes of the line.
 */
export function cappedLog(write: Log, now: () => number = Date.now): Log {
  const counts = new Map<string, Count>();
  const capped = (c: Count) => {
    if (c.dropped) write({ event: 'log-capped', ...c.of, dropped: c.dropped });
  };
  /** Room for one more key: the windows gone by let go, those that dropped lines told of. */
  const sweep = (at: number) => {
    for (const [key, c] of counts)
      if (at - c.since >= WINDOW_MS) {
        counts.delete(key);
        capped(c);
      }
  };
  return (event) => {
    try {
      const at = now();
      const { event: of, orgId, code = event.message ?? event.reason } = event;
      let key = JSON.stringify([of, code, orgId]);
      if (!counts.has(key) && counts.size >= KEYS) sweep(at);
      const shared = !counts.has(key) && counts.size >= KEYS;
      if (shared) key = SHARED;
      const last = counts.get(key);
      if (last && at - last.since < WINDOW_MS) {
        if (last.written >= MOST) return void last.dropped++;
        last.written++;
        return write(event);
      }
      counts.set(key, { since: at, written: 1, dropped: 0, of: shared ? { of: 'other' } : { of, ...(code === undefined ? {} : { code }), ...(orgId === undefined ? {} : { orgId }) } });
      write(event);
      if (last) capped(last);
    } catch {
      // A log that cannot be written is no reason to stop what was being done.
    }
  };
}
