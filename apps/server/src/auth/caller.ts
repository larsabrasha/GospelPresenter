// Who is calling: the credentials a request carries and the session they name.
import { GUEST_TOKEN, GUEST_TOKEN_PREFIX, KIOSK_TOKEN_PREFIX, type AuthError, type MutatorCtx } from '@gp/core';
import type { Accounts } from '../global/index.ts';
import type { KioskCaller } from '../global/kiosks.ts';

export interface Caller {
  orgId: string;
  sessionId: string;
  ctx: MutatorCtx;
  /** When the sign-in that made the session happened. */
  signedInAt: number;
  /** The session was made by pairing at a desktop host, not by the user signing in. */
  paired: boolean;
  /** A kiosk's token, not a person's session (PERM-R11): `ctx.userId` is then the kiosk's id. */
  kiosk?: KioskCaller;
  /**
   * A guest's token at a kiosk (AUTH-R23): `ctx.userId` is then `guest:{kioskId}`. Whether it still holds is the
   * organisation's to say (live-guest.ts); `presentationId` is set once it did (guest-routes.ts `withGuestGate`).
   */
  guest?: { kioskId: string; presentationId?: string };
}

/** The WebSocket subprotocol a poke socket is answered with; the others carry credentials. */
export const WS_PROTOCOL = 'gp.v1';

/** The two addresses a socket is let in on, by Node and by an organisation's object alike; any other is refused. */
export const SOCKET_PATHS: readonly string[] = ['/api/sync/poke', '/api/live/socket'];

/**
 * The bearer token and the paired-device token of a request. Browsers cannot
 * set headers on a WebSocket, so a poke socket offers them as subprotocols
 * (`gp.auth.<token>`, `gp.device.<token>`) rather than in the URL, which
 * would put them in logs.
 */
export function credentials(req: Request): { token: string | null; device: string | null } {
  const offered = (req.headers.get('sec-websocket-protocol') ?? '').split(',').map((s) => s.trim());
  const fromProtocol = (prefix: string) => offered.find((p) => p.startsWith(prefix))?.slice(prefix.length) || null;
  const auth = req.headers.get('authorization');
  return {
    token: auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : fromProtocol('gp.auth.'),
    device: req.headers.get('x-gp-device') ?? fromProtocol('gp.device.'),
  };
}

const refuse = (status: 401 | 403, error: AuthError) => Response.json({ error }, { status });

/**
 * A kiosk's token (PERM-R11): it acts with the role `kiosk` in its organisation, and only where `allowed`, the routes
 * presenting needs; anywhere else, a person's API, it is refused. One disconnected gets 401 (AUTH-R21).
 */
async function kioskCaller(token: string, accounts: Accounts, allowed: boolean): Promise<Caller | Response> {
  const k = await accounts.kiosks.authenticate(token);
  if (!k) return refuse(401, 'unauthenticated');
  if (!allowed) return refuse(403, 'forbidden');
  return { orgId: k.orgId, sessionId: k.kioskId, ctx: { userId: k.kioskId, role: 'kiosk' }, signedInAt: k.createdAt, paired: false, kiosk: k };
}

/**
 * A guest's token (AUTH-R23): its kiosk, still there, names the organisation, where the role `guest` has no permission
 * and its token is checked against the kiosk's session; anywhere else, a person's API, it is refused.
 */
async function guestCaller(token: string, accounts: Accounts, allowed: boolean): Promise<Caller | Response> {
  const kioskId = GUEST_TOKEN.exec(token)?.[1];
  const t = kioskId ? await accounts.kiosks.guestTarget(kioskId) : null;
  if (!t) return refuse(401, 'unauthenticated');
  if (!allowed) return refuse(403, 'forbidden');
  return { orgId: t.orgId, sessionId: t.kiosk.id, ctx: { userId: `guest:${t.kiosk.id}`, role: 'guest' }, signedInAt: 0, paired: false, guest: { kioskId: t.kiosk.id } };
}

/**
 * Who is calling: a session that exists, is not revoked or idle too long,
 * and whose user is still a member of its organisation, with the role read
 * now (D22). The organisation is the session's, never the client's (SYNC-R1).
 */
export async function authenticate(req: Request, accounts: Accounts, opts: { kiosk?: boolean } = {}): Promise<Caller | Response> {
  const { token } = credentials(req);
  if (token?.startsWith(KIOSK_TOKEN_PREFIX)) return kioskCaller(token, accounts, !!opts.kiosk);
  if (token?.startsWith(GUEST_TOKEN_PREFIX)) return guestCaller(token, accounts, !!opts.kiosk);
  const s = token ? await accounts.members.session(token) : null;
  if (!s) return refuse(401, 'unauthenticated');
  if (!s.role) return refuse(403, 'not-a-member');
  return { orgId: s.orgId, sessionId: s.sessionId, ctx: { userId: s.userId, role: s.role }, signedInAt: s.createdAt, paired: s.paired };
}
