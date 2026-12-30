// The server's events, a line of JSON each (docs/cloudflare.md, "Logs"), with a cap: a fault that comes again on every
// request (a database that will not open) writes a few lines and a count, not one line a request.
import { MutationError, safeError } from '@gp/core';

/** Where the server's events go. What they say is built from fixed words and ids (safe-error.ts), never a text. */
export type Log = (event: Record<string, unknown>) => void;

/** `e` as it may leave for a platform that logs what nothing caught with its text: its code and nothing else. */
export const plainError = (e: unknown) => new MutationError(safeError(e).code);

/** An id as our own clients make one (`randomId`). */
const RANDOM_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** An id a client chose, as the log may hold it: a client may name a thing anything, and the log takes no text of its. */
export const loggedId = (id: string) => (RANDOM_ID.test(id) ? id : 'other');

/** Lines of one kind in a window; the rest are counted. */
const MOST = 10;
const WINDOW_MS = 10 * 60_000;
/** Kinds of an event and organisation counted apart; past them its rest share one count. */
const KINDS = 20;
/** Events and organisations counted apart; past them an event's organisations share their counts, so the memory has an end. */
const GROUPS = 1000;
const REST = '*';

interface Count {
  since: number;
  written: number;
  dropped: number;
  /** What the count is of, for its `log-capped`. */
  of: Record<string, unknown>;
}

/**
 * `write` with at most MOST lines of a kind in ten minutes, a kind being an event of an organisation's with the same
 * code, address and place in the code. Where the lines stop, `log-capped` says so; the first line after the window is
 * followed by another with how many were left out. An event's kinds in an organisation have a room of their own, so
 * neither another organisation, another event nor a request of no organisation can fill it. Counted in this process's
 * memory: Cloudflare may run the Worker and an organisation's object in several at once, so the real cap is a few times
 * higher. Nothing it does throws: whoever logs goes on whatever becomes of the line.
 */
export function cappedLog(write: Log, now: () => number = Date.now): Log {
  const groups = new Map<string, Map<string, Count>>();
  const tell = (c: Count) => {
    if (c.dropped) write({ event: 'log-capped', ...c.of, dropped: c.dropped });
  };
  /** Room in `counts`: the windows gone by let go, those that dropped lines told of. */
  const sweep = (counts: Map<string, Count>, at: number) => {
    for (const [kind, c] of counts)
      if (at - c.since >= WINDOW_MS) {
        counts.delete(kind);
        tell(c);
      }
  };
  const groupOf = (of: unknown, orgId: unknown, at: number) => {
    let name = JSON.stringify([of, orgId]);
    if (!groups.has(name) && groups.size >= GROUPS)
      for (const [other, counts] of groups) {
        sweep(counts, at);
        if (!counts.size) groups.delete(other);
      }
    if (!groups.has(name) && groups.size >= GROUPS) name = JSON.stringify([of, REST]);
    const counts = groups.get(name) ?? new Map<string, Count>();
    groups.set(name, counts);
    return counts;
  };
  return (event) => {
    try {
      const at = now();
      const { event: of, orgId } = event;
      const about = kindOf(event);
      const counts = groupOf(of, orgId, at);
      let kind = JSON.stringify(about);
      if (!counts.has(kind) && counts.size >= KINDS) sweep(counts, at);
      const rest = !counts.has(kind) && counts.size >= KINDS;
      if (rest) kind = REST;
      const last = counts.get(kind);
      if (last && at - last.since < WINDOW_MS) {
        if (last.written < MOST) {
          last.written++;
          return write(event);
        }
        if (!last.dropped++) write({ event: 'log-capped', ...last.of });
        return;
      }
      counts.set(kind, { since: at, written: 1, dropped: 0, of: { of, ...(orgId !== undefined && { orgId }), ...(rest ? { rest } : about) } });
      write(event);
      if (last) tell(last);
    } catch {
      // A log that cannot be written is no reason to stop what was being done.
    }
  };
}

/** What tells an event from another of its name: its code, the address or page (masked already) and the first place in the code. */
function kindOf({ code, message, reason, path, where, at, stack }: Record<string, unknown>): Record<string, unknown> {
  const place = Array.isArray(at) ? (at[0] as unknown) : typeof stack === 'string' ? stack.split('\n', 1)[0] : undefined;
  const kind = { code: code ?? message ?? reason, path: path ?? where, at: place };
  return Object.fromEntries(Object.entries(kind).filter(([, v]) => v !== undefined));
}
