import type { Role } from '@gp/core';
import type { Accounts } from './global/index.ts';
import type { LiveSocket } from './live-hub.ts';
import { endIfGone, recheckDue, sweepMs } from './live-session.ts';

// An organisation's Durable Object's live sockets: hibernatable, so who each is, what it owns and its session to check
// again (live-session.ts) live on the socket. The runtime answers a ping without waking the object, so a socket that
// only pings is checked on the object's alarm, set for the first socket due.

/** What a live socket carries through hibernation: who it is, the sessions it owns, and its session to check again. */
export interface LiveAttachment {
  id: string;
  userId: string;
  role: Role;
  owns: string[];
  /** The hash of the session token it was let in with (live-session.ts), never the token. */
  tokenHash: string | null;
  checkedAt: number;
}

const attachment = (ws: WebSocket) => ws.deserializeAttachment() as LiveAttachment;

/**
 * The code a closing socket is answered with: its own, but for those no endpoint may send (1005 no status, 1006 gone
 * without a closing frame, 1015 a failed TLS handshake), which `close` throws on (the load test, 2026-12-14).
 */
export function answerCode(code: number): number {
  return code === 1005 || code === 1006 || code === 1015 ? 1000 : code;
}

/** A hibernatable live socket as the hub sees it. */
export function liveSocket(ws: WebSocket): LiveSocket {
  const { id, userId, role } = attachment(ws);
  return {
    id,
    userId,
    role,
    get owns() {
      return attachment(ws).owns.slice();
    },
    set owns(owns: string[]) {
      ws.serializeAttachment({ ...attachment(ws), owns } satisfies LiveAttachment);
    },
    send: (m) => ws.send(m),
  };
}

/** Checks `ws`'s session again when it is due, or at once with `force`; closes it when the session no longer holds. */
export async function recheckLive(ws: WebSocket, accounts: Accounts, ms: number, force = false): Promise<void> {
  const a = attachment(ws);
  // A socket let in before sockets kept their session has none to check: it goes on until it reconnects.
  if (a.tokenHash === undefined || (!force && !recheckDue(a.checkedAt, ms))) return;
  ws.serializeAttachment({ ...a, checkedAt: Date.now() } satisfies LiveAttachment);
  await endIfGone(accounts, a.tokenHash, a, (code, reason) => ws.close(code, reason));
}

/**
 * Sets the object's alarm for the first live socket due a check, at least half an interval on, or for the first of
 * `others` (outputs' sockets, worker-viewers.ts; idle screens, LIVE-R43) if that is sooner; none while there is none.
 * The alarm checks every socket checked that half ago (`sweepMs`), so sockets let in at different times wake the
 * object at most twice an interval, not once each.
 */
export async function armLiveCheck(ctx: DurableObjectState, ms: number, others: (number | null)[]): Promise<void> {
  const due = ctx.getWebSockets('live').map((ws) => attachment(ws)).filter((a) => a.tokenHash !== undefined).map((a) => a.checkedAt + ms);
  const at = [...(due.length ? [Math.max(Math.min(...due), Date.now() + sweepMs(ms))] : []), ...others.filter((t) => t !== null)];
  if (at.length) await ctx.storage.setAlarm(Math.min(...at));
}
