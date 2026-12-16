import { Hono, type Context } from 'hono';
import { GUEST_TOKEN_PREFIX, guestClaimRequest, guestOpenRequest, guestRows, type GuestEntry, type PullRequest } from '@gp/core';
import { handleGuestPull } from '@gp/sync/server';
import type { Org } from './app.ts';
import { credentials, type Caller } from './auth/index.ts';
import { newSecret, sha256 } from './crypto.ts';
import type { GuestKioskRef } from './global/kiosks.ts';
import type { GuestRefusal, NewGuestToken } from './live-guest.ts';
import type { LiveHub } from './live-hub.ts';

// A guest at a kiosk over HTTP (spec 04 §13; spec 01 AUTH-R23, PERM-R12): the anonymous routes a phone comes in by, and
// the gate every one of the organisation's routes puts a guest's token through. The live socket is the hub's.

/** What a guest's token may ask of the organisation's routes: its pull, and the media its rows name. */
const GUEST_PATHS = [/^POST \/api\/sync\/pull$/, /^GET \/api\/media\/[0-9a-f]{64}$/];

/**
 * `resolve` with a guest's token checked (AUTH-R23): refused on any route but GUEST_PATHS, and once its kiosk's session
 * no longer holds it; else the caller's `guest` names the presentation it controls. Anyone else's is as it was.
 */
export function withGuestGate<R extends { caller: Caller; org: Org }>(resolve: (c: Context) => Promise<R | Response>) {
  return async (c: Context): Promise<R | Response> => {
    const r = await resolve(c);
    if (r instanceof Response || r.caller.ctx.role !== 'guest') return r;
    if (!GUEST_PATHS.some((p) => p.test(`${c.req.method} ${c.req.path}`))) return c.json({ error: 'forbidden' }, 403);
    const kioskId = r.caller.ctx.userId.slice('guest:'.length);
    const hash = await sha256(credentials(c.req.raw).token ?? '');
    const presentationId = await r.org.queue.run(async () => r.org.live?.guests.presentationOf(kioskId, hash) ?? null);
    if (!presentationId) return c.json({ error: 'unauthenticated' }, 401);
    return { ...r, caller: { ...r.caller, guest: { kioskId, presentationId } } };
  };
}

/**
 * Whether a socket for `userId` may open (AUTH-R23): a guest's only with a token its kiosk's session holds, as the
 * routes check it (`withGuestGate`), since a made-up one names a kiosk too; anyone else's as authenticated.
 */
export async function guestSocketHolds(org: Pick<Org, 'queue' | 'live'>, userId: string, token: string | null): Promise<boolean> {
  if (!userId.startsWith('guest:')) return true;
  const hash = await sha256(token ?? '');
  return org.queue.run(async () => (org.live?.guests.presentationOf(userId.slice('guest:'.length), hash) ?? null) !== null);
}

/** A guest's pull (spec 01 PERM-R12): its presentation's rows alone (`handleGuestPull`). */
export async function guestPull(org: Org, presentationId: string, body: PullRequest) {
  return org.queue.run(async () => handleGuestPull(org.store, presentationId, body));
}

/** Whether a guest may fetch the blob `hash`: one its presentation's rows name (MEDIA-R10, as an output's pictures). */
export async function guestMayFetch(org: Org, presentationId: string, hash: string): Promise<boolean> {
  return org.queue.run(async () => guestRows((sql, params) => org.store.query(sql, params), presentationId).hashes.has(hash));
}

/** A kiosk a guest comes to, as the runtime found it: its organisation, and the address the guest is counted by. */
export interface GuestTarget {
  org: Org;
  live: LiveHub;
  kiosk: GuestKioskRef;
  /** As the platform's `clientAddress` counts it (an IPv6 address's /64). */
  address: string;
}

/** An organisation's object's `find`: the Worker found the kiosk in D1, and names it and the guest's address in headers. */
export function guestFromHeaders(org: Org, live: LiveHub) {
  return async (c: Context, kioskId: string): Promise<GuestTarget | null> => {
    const kiosk = JSON.parse(decodeURIComponent(c.req.header('x-guest') ?? 'null')) as GuestKioskRef | null;
    return kiosk?.id === kioskId ? { org, live, kiosk, address: c.req.header('x-address') ?? '' } : null;
  };
}

const KIOSK_ID = /^[A-Za-z0-9_-]{22}$/;

const refused = (c: Context, r: GuestRefusal) =>
  c.json({ error: r.error, ...(r.retryAfter ? { retryAfter: r.retryAfter } : {}) }, r.status, r.retryAfter ? { 'retry-after': String(r.retryAfter) } : {});

/** A new guest's token for `kioskId` (AUTH-R23): only its hash is kept, on the kiosk's session. */
async function newGuestToken(kioskId: string): Promise<NewGuestToken> {
  const token = newSecret(`${GUEST_TOKEN_PREFIX}${kioskId}.`);
  return { token, hash: await sha256(token) };
}

/**
 * The anonymous routes (spec 04 §13): `GET /api/guest/{kioskId}`, what the guest's page shows; `POST …/open`, the free
 * kiosk's QR code; `POST …/digits`, the printed QR code's page asking a presenting kiosk for digits; `POST …/claim`,
 * the digits typed. `find` is the runtime's: the kiosk in the global tables, or null for one not there.
 */
export function guestEntryRoutes(find: (c: Context, kioskId: string) => Promise<GuestTarget | null>) {
  const app = new Hono();
  const base = '/api/guest/:kioskId';
  const target = async (c: Context) => {
    const id = c.req.param('kioskId') ?? '';
    return KIOSK_ID.test(id) ? find(c, id) : null;
  };
  /** Runs `fn` on the kiosk's live sessions in the organisation's queue, or answers 404 for a kiosk not there. */
  const atKiosk = async <T>(c: Context, fn: (t: GuestTarget) => T): Promise<T | Response> => {
    const t = await target(c);
    return t ? t.org.queue.run(async () => fn(t)) : c.json({ error: 'not-found' }, 404);
  };
  const entered = (c: Context, r: GuestEntry | GuestRefusal | Response) => (r instanceof Response ? r : 'error' in r ? refused(c, r) : c.json(r));

  app.get(base, async (c) => {
    const r = await atKiosk(c, (t) => t.live.guests.state(t.kiosk));
    return r instanceof Response ? r : c.json(r);
  });

  app.post(`${base}/open`, async (c) => {
    const body = guestOpenRequest.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'invalid-request' }, 400);
    const token = await newGuestToken(c.req.param('kioskId') ?? '');
    const codeHash = await sha256(body.data.code);
    return entered(c, await atKiosk(c, (t) => t.live.guests.open(t.kiosk, body.data, codeHash, token)));
  });

  app.post(`${base}/digits`, async (c) => {
    const r = await atKiosk(c, (t) => t.live.guests.askDigits(t.kiosk, t.address));
    return r instanceof Response ? r : r === 'ok' ? c.body(null, 204) : refused(c, r);
  });

  app.post(`${base}/claim`, async (c) => {
    const body = guestClaimRequest.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'invalid-request' }, 400);
    const token = await newGuestToken(c.req.param('kioskId') ?? '');
    return entered(c, await atKiosk(c, (t) => t.live.guests.claim(t.kiosk, body.data.digits, t.address, token)));
  });

  return app;
}
