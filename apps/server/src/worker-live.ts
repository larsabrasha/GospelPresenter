import type { Role } from '@gp/core';
import type { SerialQueue } from '@gp/sync/server';
import type { Accounts } from './global/index.ts';
import type { LiveHub } from './live-hub.ts';
import { nextOrder, type LiveSocket } from './live-socket.ts';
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
  /** The hash of the session token it was let in with (live-session.ts), never the token; none once the server closed it. */
  tokenHash?: string | null;
  checkedAt: number;
  /** `LiveSocket.order`; none on one let in before sockets had it. */
  order?: number;
  /** Whether the server closed it (`endLive`): there from the start, so the mark takes no more room. */
  closed: boolean;
}

const attachment = (ws: WebSocket) => ws.deserializeAttachment() as LiveAttachment;

/**
 * Saves `kept` on `ws` if the runtime takes it (it throws on more than 16 kB): never in the way of what its caller does
 * next, a check or a close. What a client can have saved is bounded (`OWNED_MAX`, live-hub.ts), so it fits.
 */
function keep(ws: WebSocket, kept: object): void {
  try {
    ws.serializeAttachment(kept);
  } catch {
    // Its caller goes on without it.
  }
}

/** Closes `ws` from the server's side with `kept`, which says so, saved on it first; it is closed also when that fails. */
export function closeWith(ws: WebSocket, kept: { closed: true }, code: number, reason: string): void {
  keep(ws, kept);
  ws.close(code, reason);
}

/**
 * Closes a live socket from the server's side, marked first, so that nothing more is taken on it (`isEnded`). The mark
 * is on the socket, so it holds through hibernation. It is the server's close alone: what a window sent just before it
 * closed itself is still taken. Its session goes as the mark comes: a closed socket is not checked again, and one let in
 * before the mark had its place has room for it.
 */
export function endLive(ws: WebSocket, code: number, reason: string): void {
  const kept: LiveAttachment & { closed: true } = { ...attachment(ws), tokenHash: undefined, closed: true };
  closeWith(ws, kept, code, reason);
}

/** Whether the server has closed the live socket `ws`: the runtime hands over what comes until the other end answers. */
export const isEnded = (ws: WebSocket) => attachment(ws).closed;

/**
 * The code a closing socket is answered with: its own, but for those no endpoint may send (1005 no status, 1006 gone
 * without a closing frame, 1015 a failed TLS handshake), which `close` throws on (the load test, 2026-12-14).
 */
export function answerCode(code: number): number {
  return code === 1005 || code === 1006 || code === 1015 ? 1000 : code;
}

/** A hibernatable live socket as the hub sees it. */
export function liveSocket(ws: WebSocket): LiveSocket {
  const { id, userId, role, tokenHash, order = 0 } = attachment(ws);
  return {
    id,
    userId,
    role,
    tokenHash,
    order,
    get owns() {
      return attachment(ws).owns.slice();
    },
    set owns(owns: string[]) {
      ws.serializeAttachment({ ...attachment(ws), owns } satisfies LiveAttachment);
    },
    send: (m) => ws.send(m),
  };
}

/** Tells the hub that `ws` is gone, closed with `code`: what it owned freezes (LIVE-R50). It owns nothing the second time, as the connection itself ends. */
export type Gone = (ws: WebSocket, code: number) => Promise<void>;

/**
 * Checks `ws`'s session again when it is due, or at once with `force`; closes it when the session no longer holds, and
 * it is `gone` from then on, not first when the other end answers.
 */
export async function recheckLive(ws: WebSocket, accounts: Accounts, ms: number, gone: Gone, force = false): Promise<void> {
  const a = attachment(ws);
  // One the server closed has none to check, nor one let in before sockets kept their session: that goes on until it reconnects.
  if (a.tokenHash === undefined || (!force && !recheckDue(a.checkedAt, ms))) return;
  keep(ws, { ...a, checkedAt: Date.now() } satisfies LiveAttachment);
  let told: Promise<void> | undefined;
  await endIfGone(accounts, a.tokenHash, a, (code, reason) => {
    endLive(ws, code, reason);
    told = gone(ws, code);
  });
  await told;
}

const CLIENT_TAG = 'client:';

/**
 * A poke socket's tags: `poke`, its client, and for a kiosk its id, role and token's hash, to check it as a live one. A
 * client names itself, so its name has a prefix: the runtime keeps one of two equal tags, and those after would move.
 */
export const pokeTags = (clientId: string, userId: string, role: string, tokenHash: string | null) => ['poke', CLIENT_TAG + clientId, userId, role, tokenHash ?? ''];

/** The client a poke socket is for, as it named itself; one let in before the prefix has the name alone. */
export function clientOf(ctx: DurableObjectState, ws: WebSocket): string {
  const tag = ctx.getTags(ws)[1]!;
  return tag.startsWith(CLIENT_TAG) ? tag.slice(CLIENT_TAG.length) : tag;
}

/** The object's sockets of `kind`, which a socket's first tag says: the runtime finds a tag wherever it is among them. */
export const socketsOf = (ctx: DurableObjectState, kind: 'live' | 'poke' | 'viewer') => ctx.getWebSockets(kind).filter((ws) => ctx.getTags(ws)[0] === kind);

/** The `order` of a live socket let in now; it is among the object's already, with nothing saved on it yet. */
export const orderOfNext = (ctx: DurableObjectState) => nextOrder(socketsOf(ctx, 'live').map((ws) => (ws.deserializeAttachment() as LiveAttachment | null) ?? {}));

/**
 * The Worker's `liveSessionsChanged` in the object: `userId` was signed out, removed or given another role, or a kiosk
 * was disconnected, so their live sockets, and a kiosk's poke sockets (AUTH-R21), are checked now; or with `restart`,
 * a kiosk's Starta om (LIVE-R59), answered with whether one of its sockets heard it.
 */
export async function liveRecheck(ctx: DurableObjectState, o: { accounts: Accounts; ms: number; live: LiveHub; queue: SerialQueue; gone: Gone }, body: { userId: string; restart?: boolean }): Promise<Response> {
  const { userId } = body;
  if (body.restart) return Response.json({ heard: await o.queue.run(() => o.live.restartKiosk(userId)) });
  const theirs = socketsOf(ctx, 'live').filter((ws) => liveSocket(ws).userId === userId);
  await Promise.all(theirs.map((ws) => recheckLive(ws, o.accounts, o.ms, o.gone, true)));
  await recheckKioskPokes(ctx, o.accounts, userId);
  return Response.json({ heard: false });
}

/** The kiosks' poke sockets, `userId`'s only if given: each closed once its kiosk is disconnected (AUTH-R21). */
export async function recheckKioskPokes(ctx: DurableObjectState, accounts: Accounts, userId?: string): Promise<void> {
  for (const ws of socketsOf(ctx, 'poke')) {
    const [, , user, role, hash] = ctx.getTags(ws);
    if (user && role === 'kiosk' && (!userId || user === userId)) await endIfGone(accounts, hash || null, { userId: user, role }, (code, reason) => ws.close(code, reason));
  }
}

/**
 * While a kiosk's poke socket is open, the alarm comes at least once an interval to check it again: the runtime answers
 * its pings unwoken, and a recheck at Koppla från that failed would otherwise leave it open. A whole interval, not half,
 * as the kiosk's live socket wakes the object about as often anyway.
 */
export function kioskPokeDue(ctx: DurableObjectState, ms: number): number | null {
  return socketsOf(ctx, 'poke').some((ws) => ctx.getTags(ws)[3] === 'kiosk') ? Date.now() + ms : null;
}

/**
 * Sets the object's alarm for the first live socket due a check, at least half an interval on, or for the first of
 * `others` (outputs' sockets, worker-viewers.ts; idle screens, LIVE-R43) if that is sooner; none while there is none.
 * The alarm checks every socket checked that half ago (`sweepMs`), so sockets let in at different times wake the
 * object at most twice an interval, not once each.
 */
export async function armLiveCheck(ctx: DurableObjectState, ms: number, others: (number | null)[]): Promise<void> {
  const due = socketsOf(ctx, 'live').map((ws) => attachment(ws)).filter((a) => a.tokenHash !== undefined).map((a) => a.checkedAt + ms);
  const at = [...(due.length ? [Math.max(Math.min(...due), Date.now() + sweepMs(ms))] : []), ...others.filter((t) => t !== null)];
  if (at.length) await ctx.storage.setAlarm(Math.min(...at));
}
