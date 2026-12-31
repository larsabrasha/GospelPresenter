import type { Role } from '@gp/core';
import { sha256 } from './crypto.ts';
import type { Accounts } from './global/index.ts';

// A live socket's session, checked again now and then (the security reviews, 2026-11-09 and 2026-12-05): HTTP asks
// for the session on every request, but a socket was let in once. Signing out, a revoked session, a removed member or a
// new role ends the socket within this time: after its next message, or by a timer (Node) or an alarm (the Durable
// Object) when it sends nothing or only pings, which the Worker's runtime answers without waking the object. The
// check runs after a message, so a slide change never waits for the database; at most one more message gets through.
// Once the server has closed a socket it takes nothing more on it, also before the other end has answered the close.
// Signing out, removing a member and changing a role also check that user's sockets at once (`liveSessionsChanged`).
// A kiosk's socket holds while the kiosk does: Koppla från ends it (AUTH-R21).

/** How long a live socket's session is trusted before it is checked again. */
export const LIVE_SESSION_CHECK_MS = 60_000;

/** The shortest time between two timed checks, whatever the interval (tests shorten it to nothing). */
const LIVE_SWEEP_MIN_MS = 1000;

/** How often the timed checks run (Node's timer, the object's alarm): every half interval, never under LIVE_SWEEP_MIN_MS. */
export const sweepMs = (ms: number) => Math.max(ms / 2, LIVE_SWEEP_MIN_MS);

/** The hash of the session token a socket was let in with, which is all it keeps. */
export const liveTokenHash = (token: string | null) => (token ? sha256(token) : Promise.resolve(null));

/** Whether the session behind `tokenHash` still stands for `who`: not signed out or revoked, a member with the same role. */
async function liveSessionHolds(accounts: Accounts, tokenHash: string | null, who: { userId: string; role: Role }): Promise<boolean> {
  if (who.role === 'kiosk') return !!tokenHash && accounts.kiosks.holds(tokenHash, who.userId);
  // A guest's token is the kiosk session's to end (live-guest.ts): its socket goes with the kiosk, and sees nothing before.
  if (who.role === 'guest') return accounts.kiosks.existsAnywhere(who.userId.slice('guest:'.length));
  const s = tokenHash ? await accounts.members.sessionByHash(tokenHash) : null;
  return !!s && s.userId === who.userId && s.role === who.role;
}

/** Whether a socket whose session was checked at `checkedAt` is due for its next check. */
export const recheckDue = (checkedAt: number, ms: number, now = Date.now()) => now - checkedAt >= ms;

/**
 * Closes the socket (`close`) when its session no longer holds, with the code a page reconnects on and is refused. A
 * check that fails (the database out of reach) leaves it open: the next check tries again.
 */
export async function endIfGone(accounts: Accounts, tokenHash: string | null, who: { userId: string; role: Role }, close: (code: number, reason: string) => void): Promise<void> {
  if (!(await liveSessionHolds(accounts, tokenHash, who).catch(() => true))) close(4401, 'session-ended');
}
