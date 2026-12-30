// A presenting device that lost the server, in the log (docs/cloudflare.md, "Logs"): `live-owner-lost` when the server
// notices, which may be long after when a Wi-Fi died, and `live-owner-back` with how long it was away when it reports
// again. One lost and never back did not come back. The hub calls these last, after everything is sent, and nothing
// here throws: what the outputs show never waits for a line in a log.
import type { LiveStore } from './live-tables.ts';
import type { Log } from './server-log.ts';

/** Lines a session writes in a window, counted in the database: an organisation's object forgets as it sleeps between slides. */
const MOST = 10;
const WINDOW_MS = 10 * 60_000;

/** An id as our own clients make one (`randomId`); a client may name its session anything, and the log takes no text of its. */
const RANDOM_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idOf = (sessionId: string) => (RANDOM_ID.test(sessionId) ? sessionId : 'other');

export class LiveOwnerLog {
  constructor(
    private store: LiveStore,
    private now: () => number,
    private log: Log,
    private orgId: string | null,
  ) {}

  /** `sessionId`, which shows a presentation, has no owner any more: its last socket closed with `closeCode`. */
  lost(sessionId: string, kiosk: boolean, closeCode: number | undefined) {
    this.quietly(() => {
      // A runtime may say twice that a socket is gone (an error, then its close).
      if (this.store.query('SELECT 1 FROM live_owner_log WHERE session_id = ? AND lost_at IS NOT NULL', [sessionId]).length) return;
      this.store.query('INSERT INTO live_owner_log (session_id, lost_at, since, n) VALUES (?, ?, 0, 0) ON CONFLICT (session_id) DO UPDATE SET lost_at = excluded.lost_at', [
        sessionId,
        this.now(),
      ]);
      this.write(sessionId, { event: 'live-owner-lost', kiosk, closeCode: Number.isInteger(closeCode) ? closeCode : null });
    });
  }

  /** Its owner reports: a line if it was away, as the client measured (`awayMs`) or, from one that does not, since the server noticed. */
  reported(sessionId: string, kiosk: boolean, awayMs: number | undefined) {
    this.quietly(() => {
      const [row] = this.store.query('SELECT lost_at FROM live_owner_log WHERE session_id = ?', [sessionId]) as { lost_at: number | null }[];
      const since = row?.lost_at ?? null;
      if (since === null && awayMs === undefined) return; // it was never away: every slide comes here
      if (row) this.store.query('UPDATE live_owner_log SET lost_at = NULL WHERE session_id = ?', [sessionId]);
      else this.store.query('INSERT INTO live_owner_log (session_id, lost_at, since, n) VALUES (?, NULL, 0, 0)', [sessionId]);
      this.write(sessionId, { event: 'live-owner-back', kiosk, awayMs: awayMs ?? Math.max(0, this.now() - since!), by: awayMs === undefined ? 'server' : 'client' });
    });
  }

  /** The session ended: nothing to come back to. */
  ended(sessionId: string) {
    this.quietly(() => void this.store.query('DELETE FROM live_owner_log WHERE session_id = ?', [sessionId]));
  }

  /** One line of the session's MOST in a window; the one past them says that the rest are left out, and then nothing. */
  private write(sessionId: string, { event, ...what }: Record<string, unknown>) {
    const [row] = this.store.query('SELECT since, n FROM live_owner_log WHERE session_id = ?', [sessionId]) as { since: number; n: number }[];
    const now = this.now();
    const [since, n] = row && now - row.since < WINDOW_MS ? [row.since, row.n + 1] : [now, 1];
    if (n > MOST + 1) return;
    this.store.query('UPDATE live_owner_log SET since = ?, n = ? WHERE session_id = ?', [since, n, sessionId]);
    const of = { orgId: this.orgId, sessionId: idOf(sessionId) };
    this.log(n > MOST ? { event: 'log-capped', of: 'live-owner', ...of } : { event, ...of, ...what });
  }

  private quietly(fn: () => void) {
    try {
      fn();
    } catch {
      // No line then: presenting goes on.
    }
  }
}
