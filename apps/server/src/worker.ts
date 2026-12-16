import { DurableObject } from 'cloudflare:workers';
import { Hono, type Context } from 'hono';
import { LIVE_PING, LIVE_PONG, mediaKey, type LegacyUser, type Poke, type Role } from '@gp/core';
import { outputRoutes, syncRoutes, type Org } from './app.ts';
import { playRoutes } from './video-routes.ts';
import { authenticate, authRoutes, credentials, isApiPath, SOCKET_PATHS, WS_PROTOCOL } from './auth/index.ts';
import { mailConfigFrom } from './mail.ts';
import { GoogleOidc, TEST_ISSUER_BUILD } from './google.ts';
import { Accounts, addressPrefix, migrateGlobal, tooManyAttempts } from './global/index.ts';
import { LiveHub } from './live-hub.ts';
import { answerPictureCall, authenticateMcp, mcpRoutes, pictureCall } from './mcp.ts';
import { capBodies } from './body-cap.ts';
import { calendarFeedServeRoutes, FEED_ROUTES } from './calendar-feed.ts';
import type { CalendarFeedTarget } from './global/calendar-feeds.ts';
import { logServerErrors } from './server-error.ts';
import { LIVE_SESSION_CHECK_MS, liveTokenHash, sweepMs } from './live-session.ts';
import { answerCode, armLiveCheck, kioskPokeDue, liveRecheck, liveSocket, pokeTags, recheckKioskPokes, recheckLive, type LiveAttachment } from './worker-live.ts';
import { r2Storage, recordBlob, type R2Like } from './media.ts';
import { webFetch, webFetchPicture, type WebFetch } from './picture-fetch.ts';
import { calendarImportRoutes } from './calendar-import.ts';
import { calendarSubscriptionRoutes, refreshSubscriptions } from './calendar-subscriptions.ts';
import { hourly } from './worker-hourly.ts';
import { PlayTokens } from './play-tokens.ts';
import { Passkeys } from './webauthn.ts';
import { lookupThrottled, WatchRegistry } from './watch.ts';
import { screenPairRoutes, screenStartRoutes } from './screen-routes.ts';
import { ScreenRegistry } from './screens.ts';
import { isAppPage, staticHeaders } from './static.ts';
import { PokeCoalescer, SerialQueue } from '@gp/sync/server';
import { d1Sql, durableSqliteStore } from './worker-store.ts';
import { guestEntryRoutes, guestFromHeaders, guestSocketHolds, withGuestGate } from './guest-routes.ts';
import { WorkerViewers } from './worker-viewers.ts';
import { VIEWER_SOCKET } from './viewer-socket.ts';
import { appCors } from './cors.ts';
import { backupOrg, orgContent, type BackupBucket } from './backup-r2.ts';

/**
 * The client's address on Cloudflare, as counted (`addressPrefix`): its own header, which no client can set, and which
 * the Worker passes on to an organisation's object.
 */
const cloudflareAddress = (c: Context) => addressPrefix(c.req.header('cf-connecting-ip') ?? 'unknown');

interface Env {
  DB: D1Database;
  /** Where picture blobs are kept (D31). Without the binding the media endpoints answer 503. */
  MEDIA?: R2Bucket;
  ORG: DurableObjectNamespace<OrgDurableObject>;
  SPIKE_DEBUG?: string;
  POKE_WINDOW_MS?: string;
  /** What first-run setup must be given (D19). Unset: setup stays closed. A secret, so never in wrangler.toml. */
  SETUP_TOKEN?: string;
  /** The Superadmins' addresses, comma-separated (docs/accounts-and-roles.md); without it the mark setup gave counts. */
  SUPER_ADMINS?: string;
  SESSION_IDLE_MS?: string;
  /** Tests only: how long a picture blob nothing names is kept. */
  MEDIA_GRACE_MS?: string;
  /** Test builds only (GP_TEST_ISSUER): MCP may fetch a picture from this machine, which the tests serve it from. */
  PICTURE_TEST_LOOPBACK?: string;
  /** Sign-in with Google. Without both, nobody can sign in or set up. The secret is a secret: never in wrangler.toml. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The public origin, e.g. https://app.example.org: the redirect URI is `{it}/api/auth/google/callback`. */
  GOOGLE_REDIRECT_BASE_URL?: string;
  /** Test builds only (GP_TEST_ISSUER): a fake issuer instead of Google. A deploy build refuses to start with it set. */
  GOOGLE_TEST_ISSUER?: string;
  /** Passkeys: the RP ID (the domain, e.g. app.example.org) and the allowed origins, comma-separated. Both, or passkeys are off. */
  PASSKEY_RP_ID?: string;
  PASSKEY_ORIGINS?: string;
  /** Tests only: how young a session must be to add a login. */
  FRESH_SIGN_IN_MS?: string;
  /** How long a live socket's session is trusted before its next message checks it (`LIVE_SESSION_CHECK_MS`; tests shorten it). */
  LIVE_SESSION_CHECK_MS?: string;
  /** The built web app (Workers static assets, wrangler.toml's [assets]). Without it, only the API answers. */
  ASSETS?: Fetcher;
  /** E-mail through Resend: the key (a secret), the sender ("Gospel Presenter <noreply@example.org>") and the app's public address for links. All three, or no mail. */
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  APP_URL?: string;
  /** The nightly backups (backup-r2.ts): a bucket of their own. Without it, the hourly trigger does nothing. */
  BACKUPS?: R2Bucket;
  /** How many files a backup run copies per organisation (default 15: the free plan's 50 reads and writes a run). */
  BACKUP_BUDGET?: string;
  /** Workers Rate Limiting (wrangler.toml's [[ratelimits]]): one address fetching a valid public link again and again. Without it, no limit. */
  PUBLIC_LIMIT?: RateLimit;
}

function passkeysOf(env: Env): Passkeys | null {
  if (!env.PASSKEY_RP_ID || !env.PASSKEY_ORIGINS) return null;
  return new Passkeys({ rpId: env.PASSKEY_RP_ID, origins: env.PASSKEY_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) });
}

function googleOf(env: Env): GoogleOidc | null {
  if (env.GOOGLE_TEST_ISSUER && !TEST_ISSUER_BUILD) throw new Error('GOOGLE_TEST_ISSUER is set, but this build does not allow a test issuer');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return new GoogleOidc({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectBaseUrl: env.GOOGLE_REDIRECT_BASE_URL || undefined,
    testIssuer: TEST_ISSUER_BUILD ? env.GOOGLE_TEST_ISSUER || undefined : undefined,
  });
}

/** One per organisation: serialises its pushes and holds its poke WebSockets (hibernatable). */
export class OrgDurableObject extends DurableObject<Env> {
  private org: Org;
  private app: Hono;
  private live: LiveHub;
  private accounts: Accounts;
  private liveSessionCheckMs: number;
  private fetchCalendar: WebFetch;
  private viewers: WorkerViewers;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // A live socket's ping, or an output's, is answered by the runtime: the object is not woken for it, so it can sleep.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE_PING, LIVE_PONG));
    const poke = new PokeCoalescer((exclude, seq) => {
      const msg = JSON.stringify({ type: 'poke', seq } satisfies Poke);
      for (const ws of ctx.getWebSockets('poke')) if (ctx.getTags(ws)[1] !== exclude) ws.send(msg);
    }, Number(env.POKE_WINDOW_MS ?? 500));
    const store = durableSqliteStore(ctx.storage);
    // Which socket owns which session lives on the socket, so it survives hibernation.
    const screens = new ScreenRegistry(d1Sql(env.DB));
    const queue = new SerialQueue();
    this.live = new LiveHub(
      store,
      () => ctx.getWebSockets('live').map(liveSocket),
      Date.now,
      (ids) => void screens.release(ids).catch(() => undefined),
      (fn, ms) => setTimeout(() => void queue.run(async () => fn()).catch(() => undefined), ms),
      // The idle check (LIVE-R43) on the alarm, so a bound screen lets the object hibernate between slides.
      () => void this.arm().catch(() => undefined),
    );
    this.org = { store, queue, poke, live: this.live };
    this.viewers = new WorkerViewers(ctx, this.live, queue, () => this.arm()); // before any request: the list as it was
    // The Worker has authenticated the caller against D1 and passes the result in headers.
    const resolveCaller = withGuestGate(async (c: Context) => {
      const userId = c.req.header('x-user')!;
      const role = c.req.header('x-role') as Role;
      // Sync needs neither when the session signed in nor how: those matter only to the auth routes.
      return { caller: { orgId: c.req.header('x-org')!, sessionId: c.req.header('x-session') ?? '', ctx: { userId, role }, signedInAt: 0, paired: true }, org: this.org };
    });
    this.app = syncRoutes(resolveCaller, {
      debug: env.SPIKE_DEBUG === '1',
      media: env.MEDIA ? r2Storage(env.MEDIA as unknown as R2Like) : null,
      mediaGraceMs: env.MEDIA_GRACE_MS ? Number(env.MEDIA_GRACE_MS) : undefined,
      // The organisation's object writes its codes to the global index in D1.
      watch: new WatchRegistry(d1Sql(env.DB)),
      playTokens: new PlayTokens(d1Sql(env.DB)),
    });
    // The organisation's routes log what they throw too; the Worker's own are in `globals`.
    logServerErrors(this.app, log);
    const media = env.MEDIA ? r2Storage(env.MEDIA as unknown as R2Like) : null;
    // A video's stream: the Worker checked the token in D1 and names its organisation (only it reaches this object).
    this.app.route(
      '/',
      playRoutes(async (c) => {
        const orgId = c.req.header('x-play-org');
        return orgId ? { org: this.org, orgId } : null;
      }, media),
    );
    // An output: the Worker found the code (or a temporary screen's id) in D1 and names the output in headers.
    for (const kind of ['watch', 'display', 'screen'] as const) {
      this.app.route(
        '/',
        outputRoutes(kind, async (c, code) => {
          if (c.req.header('x-code') !== code) return null;
          return {
            org: this.org,
            live: this.live,
            orgId: c.req.header('x-org')!,
            orgName: decodeURIComponent(c.req.header('x-org-name') ?? ''),
            displayId: c.req.header('x-display')!,
            code,
          };
        }, media, cloudflareAddress, (c, info, wire) => this.viewers.accept(c, info, wire)),
      );
    }
    this.accounts = accountsOf(env);
    this.liveSessionCheckMs = env.LIVE_SESSION_CHECK_MS ? Number(env.LIVE_SESSION_CHECK_MS) : LIVE_SESSION_CHECK_MS;
    this.app.route('/', screenPairRoutes(resolveCaller, { screens, accounts: this.accounts, clientAddress: cloudflareAddress }));
    this.app.route('/', guestEntryRoutes(guestFromHeaders(this.org, this.live))); // a guest at a kiosk: the Worker found it
    // The Worker checked the MCP key in D1 and names its maker as it names a session's user.
    // A Worker reaches no private network, so its fetch needs no look-up of a host's addresses (picture-fetch.ts).
    const fetchPicture = webFetchPicture({ allowLoopback: TEST_ISSUER_BUILD && env.PICTURE_TEST_LOOPBACK === '1' });
    this.app.route('/', mcpRoutes(resolveCaller, log, { media, fetchPicture }));
    this.fetchCalendar = webFetch({ allowLoopback: TEST_ISSUER_BUILD && env.PICTURE_TEST_LOOPBACK === '1' });
    this.app.route('/', calendarSubscriptionRoutes(resolveCaller, this.fetchCalendar, log));
    // A calendar feed: the Worker found the secret in D1 and names the feed in a header.
    this.app.route(
      '/',
      calendarFeedServeRoutes(async (c) => {
        const feed = c.req.header('x-feed');
        return feed ? { org: this.org, feed: JSON.parse(decodeURIComponent(feed)) as CalendarFeedTarget } : null;
      }, env.APP_URL),
    );
    // A picture the stateless Worker made for MCP and stored, recorded here (mcp.ts `answerPictureCall`). Only the
    // Worker reaches this object, and it hands it no request from outside on this path (`orgPaths`).
    this.app.post('/internal/mcp-blob', async (c) => {
      const b = (await c.req.json()) as { hash: string; type: string; size: number };
      return c.json({ known: await recordBlob(this.org, b.hash, b.type, b.size) });
    });
  }

  override async fetch(request: Request): Promise<Response> {
    if (isUpgrade(request)) {
      const url = new URL(request.url);
      // An output's socket: the Worker found its code (`x-code`), and the output's route opens it (worker-viewers.ts).
      if (request.headers.get('x-code') && VIEWER_SOCKET.test(url.pathname)) return this.app.fetch(request);
      // Only a caller the Worker signed in (`x-user`; a guest with a token its kiosk holds), and only the two sockets.
      if (!request.headers.get('x-user') || !SOCKET_PATHS.includes(url.pathname) || !(await guestSocketHolds(this.org, request.headers.get('x-user')!, credentials(request).token ?? null))) return Response.json({ error: 'not-found' }, { status: 404 });
      const pair = new WebSocketPair();
      if (url.pathname === '/api/live/socket') {
        this.ctx.acceptWebSocket(pair[1], ['live']);
        pair[1].serializeAttachment({
          id: crypto.randomUUID(),
          userId: request.headers.get('x-user')!,
          role: request.headers.get('x-role') as Role,
          owns: [],
          tokenHash: await liveTokenHash(credentials(request).token),
          checkedAt: Date.now(),
        } satisfies LiveAttachment);
        const s = liveSocket(pair[1]);
        void this.org.queue.run(() => this.live.opened(s));
        await this.arm();
      } else this.ctx.acceptWebSocket(pair[1], pokeTags(url.searchParams.get('clientId') ?? '', request.headers.get('x-user')!, request.headers.get('x-role')!, request.headers.get('x-role') === 'kiosk' ? await liveTokenHash(credentials(request).token) : null));
      // The client offered credentials as subprotocols too; the answer names only this one.
      return new Response(null, { status: 101, webSocket: pair[0], headers: { 'sec-websocket-protocol': WS_PROTOCOL } });
    }
    // The organisation was deleted (`DELETE /api/orgs/{id}`): only the Worker reaches this path, through the stub.
    if (new URL(request.url).pathname === '/internal/drop' && request.method === 'POST') {
      for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'organisation deleted');
      this.live.dispose();
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    // A user signed out, removed or given another role, a kiosk disconnected or restarted (`liveSessionsChanged`).
    if (new URL(request.url).pathname === '/internal/live-recheck' && request.method === 'POST') {
      return liveRecheck(this.ctx, { accounts: this.accounts, ms: this.liveSessionCheckMs, live: this.live, queue: this.org.queue }, (await request.json()) as { userId: string; restart?: boolean });
    }
    // The nightly backup (backup-r2.ts), started by the Worker's hourly trigger with the organisation's name and users.
    if (new URL(request.url).pathname === '/internal/backup' && request.method === 'POST' && this.env.MEDIA && this.env.BACKUPS) {
      const a = (await request.json()) as { orgId: string; orgName: string; users: LegacyUser[]; budget: number };
      const report = await backupOrg({ ...a, read: () => this.org.queue.run(() => orgContent(this.org.store)), media: this.env.MEDIA as unknown as BackupBucket, backups: this.env.BACKUPS as unknown as BackupBucket });
      return Response.json(report);
    }
    // The subscribed calendars due (calendar-subscriptions.ts), on the Worker's hourly trigger.
    if (new URL(request.url).pathname === '/internal/subscriptions' && request.method === 'POST') return Response.json({ fetched: await refreshSubscriptions(this.org, this.fetchCalendar, Date.now(), log) });
    return this.app.fetch(request);
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (this.ctx.getTags(ws)[0] === 'viewer') return this.viewers.message(ws, text);
    if (this.ctx.getTags(ws)[0] !== 'live') return;
    await this.org.queue.run(() => this.live.message(liveSocket(ws), text));
    // After the message, never before it (live-session.ts): the session is checked again now and then.
    await recheckLive(ws, this.accounts, this.liveSessionCheckMs);
  }
  /** Live sockets due a check (worker-live.ts), outputs' sockets gone silent, idle screens; then, whatever failed, the next alarm. */
  override async alarm() {
    await Promise.all(this.ctx.getWebSockets('live').map((ws) => recheckLive(ws, this.accounts, sweepMs(this.liveSessionCheckMs))))
      .then(() => recheckKioskPokes(this.ctx, this.accounts))
      .then(() => this.viewers.sweep())
      .then(() => ((this.live.idleDue() ?? Infinity) <= Date.now() ? this.org.queue.run(() => this.live.checkIdle()) : undefined))
      .finally(() => this.arm())
      .catch((e: unknown) => log({ event: 'alarm-failed', message: String(e) })); // logged, not retried: the next is set
  }
  private arm() {
    return armLiveCheck(this.ctx, this.liveSessionCheckMs, [this.viewers.due(), this.live.idleDue(), kioskPokeDue(this.ctx, this.liveSessionCheckMs)]);
  }
  override async webSocketClose(ws: WebSocket, code: number) {
    await this.gone(ws);
    ws.close(answerCode(code), 'closing');
  }
  /** A socket that failed is gone as surely as one that closed: what it owned freezes, an output's viewer is let go. */
  override async webSocketError(ws: WebSocket) {
    await this.gone(ws);
  }
  private async gone(ws: WebSocket) {
    if (this.ctx.getTags(ws)[0] === 'viewer') this.viewers.closed(ws);
    if (this.ctx.getTags(ws)[0] === 'live') await this.org.queue.run(() => this.live.closed(liveSocket(ws)));
  }
}

/** Whether `request` asks for a websocket (the header's value is case-insensitive). */
const isUpgrade = (request: Request) => request.headers.get('upgrade')?.toLowerCase() === 'websocket';

/** The server's events as JSON lines, kept in Workers Logs (docs/cloudflare.md, "Logs"). */
const log = (e: Record<string, unknown>) => console.warn(JSON.stringify(e));

/** The global tables' services against D1, as the Worker and every organisation's object make them. */
function accountsOf(env: Env): Accounts {
  return new Accounts(d1Sql(env.DB), { sessionIdleMs: env.SESSION_IDLE_MS ? Number(env.SESSION_IDLE_MS) : undefined, superAdmins: superAdminsOf(env) });
}

/** The global tables and the auth routes, made once per isolate (and again if the migration failed). */
let ready: Promise<{ accounts: Accounts; auth: Hono }> | undefined;
function globals(env: Env) {
  ready ??= (async () => {
    const sql = d1Sql(env.DB);
    await migrateGlobal(sql);
    const accounts = accountsOf(env);
    const auth = authRoutes({
      accounts,
      setupToken: env.SETUP_TOKEN || null,
      clientAddress: cloudflareAddress,
      google: googleOf(env),
      passkeys: passkeysOf(env),
      freshSignInMs: env.FRESH_SIGN_IN_MS ? Number(env.FRESH_SIGN_IN_MS) : undefined,
      mail: mailConfigFrom({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, appUrl: env.APP_URL }),
      dropOrgData: async (orgId) => {
        await env.ORG.get(env.ORG.idFromName(orgId)).fetch('https://org/internal/drop', { method: 'POST' });
        if (env.MEDIA) await r2Storage(env.MEDIA as unknown as R2Like).deleteAll(`org/${orgId}/`);
      },
      liveSessionsChanged: async (orgId, userId, restart) => {
        const r = await env.ORG.get(env.ORG.idFromName(orgId)).fetch('https://org/internal/live-recheck', { method: 'POST', body: JSON.stringify({ userId, restart }) });
        return r.status === 200 && ((await r.json()) as { heard: boolean }).heard; // an object of an older deploy answers 204
      },
      debug: env.SPIKE_DEBUG === '1',
      log,
    });
    logServerErrors(auth, log);
    return { accounts, auth };
  })().catch((e: unknown) => {
    ready = undefined;
    throw e;
  });
  return ready;
}

/** The headers the Worker tells an organisation's object who and what with: a request's own are never passed on. */
const TRUSTED = ['x-user', 'x-role', 'x-session', 'x-org', 'x-play-org', 'x-display', 'x-org-name', 'x-code', 'x-feed', 'x-guest', 'x-address'];

/**
 * The request to organisation `orgId`'s object, with every trusted header the client sent removed and `trusted` set.
 * A websocket is only a signed-in caller's (`x-user`), or an output's socket whose code was found (`x-code`, LIVE-R35):
 * one on any other anonymous address (a video, a calendar feed) is refused here, never handed on (the security review,
 * 2026-12-05).
 */
async function toOrg(c: Context<{ Bindings: Env }>, orgId: string, trusted: Record<string, string>): Promise<Response> {
  const viewer = !!trusted['x-code'] && VIEWER_SOCKET.test(c.req.path);
  if (isUpgrade(c.req.raw) && !trusted['x-user'] && !viewer) return c.json({ error: 'not-found' }, 404);
  const headers = new Headers(c.req.raw.headers);
  for (const h of TRUSTED) headers.delete(h);
  for (const [h, v] of Object.entries(trusted)) headers.set(h, v);
  return c.env.ORG.get(c.env.ORG.idFromName(orgId)).fetch(new Request(c.req.raw, { headers }));
}

/** Paths an organisation's Durable Object answers; everything else is the global auth API. */
const orgPaths = ['/api/sync/', '/api/bibles/', '/api/media/', '/api/live/', '/api/import/legacy', '/api/debug/dump', '/api/calendar-subscriptions/'];

const worker = new Hono<{ Bindings: Env }>();

// The phone app's calls, before everything else: a preflight carries no credentials (cors.ts).
worker.use('/api/*', appCors());
worker.use('/api/*', capBodies); // every body, before any route reads it or hands it to an organisation's object (body-cap.ts)

worker.use('/api/debug/*', async (c, next) => (c.env.SPIKE_DEBUG === '1' ? next() : c.notFound()));

// Sign-in and users are answered here, against D1. Everything for an
// organisation is authenticated against D1, then handed to its Durable Object.
// Public outputs and saved screens (spec 04 §5, §6): anonymous. The code names the organisation and the output.
const toOutput = (c: Context<{ Bindings: Env }>, target: { orgId: string; orgName: string; displayId: string }, key: string) => {
  return toOrg(c, target.orgId, { 'x-org': target.orgId, 'x-display': target.displayId, 'x-org-name': encodeURIComponent(target.orgName), 'x-code': key });
};
for (const kind of ['watch', 'display'] as const) {
  worker.get(`/api/${kind}/:code/*`, async (c) => {
    const { accounts } = await globals(c.env); // the global tables are migrated before the first lookup
    const target = await lookupThrottled(new WatchRegistry(d1Sql(c.env.DB)), accounts, c.req.param('code'), cloudflareAddress(c), kind);
    if (target && 'lockedUntil' in target) return tooManyAttempts(target.lockedUntil, Date.now());
    if (!target) return c.json({ error: 'not-found' }, 404);
    // A page asks `/exists` only when its stream failed; a 429 is no 404 to it, so it goes on trying (watchStream.ts).
    if (c.req.path.endsWith('/exists') && (await overLimit(c, `exists:${target.orgId}:${target.displayId}`))) return limited(c);
    return toOutput(c, target, c.req.param('code'));
  });
}
/**
 * Whether one address (its /64 for IPv6) has fetched the public link `what` names past PUBLIC_LIMIT's share (the
 * Workers Rate Limiting binding, wrangler.toml); never without the binding. Keyed by what the link names, never its secret.
 */
async function overLimit(c: Context<{ Bindings: Env }>, what: string): Promise<boolean> {
  if (!c.env.PUBLIC_LIMIT) return false;
  const { success } = await c.env.PUBLIC_LIMIT.limit({ key: `${what}:${cloudflareAddress(c)}` });
  return !success;
}

/** The answer past PUBLIC_LIMIT: its period is a minute. */
const limited = (c: Context) => c.json({ error: 'too-many-requests' }, 429, { 'retry-after': '60' });

// A temporary screen (spec 04 §5): its id, a secret, names the organisation it is paired with.
worker.get('/api/screen/:id/*', async (c) => {
  await globals(c.env);
  const target = await new ScreenRegistry(d1Sql(c.env.DB)).orgOf(c.req.param('id'));
  if (!target) return c.json({ error: 'not-found' }, 404);
  return toOutput(c, { ...target, displayId: c.req.param('id') }, c.req.param('id'));
});
// A video's `<video src>` (TODO.md "Video"): the token, checked in D1, names the organisation; no session header.
worker.get('/api/play/:token/:hash', async (c) => {
  await globals(c.env);
  const orgId = await new PlayTokens(d1Sql(c.env.DB)).orgOf(c.req.param('token'), c.req.param('hash'));
  if (!orgId) return c.json({ error: 'not-found' }, 404);
  return toOrg(c, orgId, { 'x-play-org': orgId });
});
// A guest at a kiosk (spec 04 §13): anonymous; the kiosk, in D1, names its organisation, and the address is counted there.
worker.on(['GET', 'POST'], ['/api/guest/:kioskId', '/api/guest/:kioskId/:what'], async (c) => {
  const t = await (await globals(c.env)).accounts.kiosks.guestTarget(c.req.param('kioskId'));
  if (!t) return c.json({ error: 'not-found' }, 404);
  if (await overLimit(c, `guest:${t.kiosk.id}`)) return limited(c);
  return toOrg(c, t.orgId, { 'x-guest': encodeURIComponent(JSON.stringify(t.kiosk)), 'x-address': cloudflareAddress(c) });
});
// Made once per isolate, like the auth routes: every TV showing a code asks every 3 s.
let screenStart: Hono | undefined;
worker.post('/api/screen', async (c) => {
  const { accounts } = await globals(c.env);
  screenStart ??= screenStartRoutes({ screens: new ScreenRegistry(d1Sql(c.env.DB)), accounts, clientAddress: cloudflareAddress });
  return screenStart.fetch(c.req.raw);
});

// The web app, as the Node server serves it (node.ts): every request reaches the Worker first
// (`run_worker_first`), so the app gets its CSP and index.html and /sw.js get `no-cache`.
worker.all('*', async (c, next) => {
  const assets = c.env.ASSETS;
  // `/.well-known/` is MCP's OAuth metadata (auth/oauth-routes.ts), answered by the routes, not a page of the app.
  if (!assets || isApiPath(c.req.path) || c.req.path.startsWith('/.well-known/')) return next();
  // With `html_handling = "none"` /index.html is served as it is, never redirected to `/`: the
  // service worker keeps it under that name, and a kept redirect would break navigation offline.
  const res = await assets.fetch(isAppPage(c.req.path) ? new Request(new URL('/index.html', c.req.url), c.req.raw) : c.req.raw);
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(staticHeaders(c.req.path))) out.headers.set(k, v);
  return out;
});

// A calendar feed (docs/planning.md, "Calendar feeds"): its secret, checked in D1, names the feed and its organisation,
// whose object writes it.
for (const [path, secretOf] of FEED_ROUTES) {
  worker.get(path, async (c) => {
    const { accounts } = await globals(c.env);
    const secret = secretOf(c.req.param('file')!);
    const feed = secret ? await accounts.calendarFeeds.resolve(secret) : null;
    if (!feed) return c.json({ error: 'not-found' }, 404);
    // A calendar app fetches a feed every hour or so: a flood of one link would only fill the organisation's queue.
    if (await overLimit(c, `calendar:${feed.orgId}:${feed.userId ?? ''}:${feed.scope}`)) return limited(c);
    // Encoded, as `x-org-name` is: a header carries no character outside Latin-1, and a church's name may have one.
    return toOrg(c, feed.orgId, { 'x-feed': encodeURIComponent(JSON.stringify(feed)) });
  });
}

// Importera från kalender: fetched here, in the stateless Worker, for a signed-in member; no organisation's object.
worker.route('/', calendarImportRoutes(async (c) => authenticate(c.req.raw, (await globals(c.env as Env)).accounts).then((caller) => (caller instanceof Response ? caller : { caller })), (c) => webFetch({ allowLoopback: TEST_ISSUER_BUILD && (c.env as Env).PICTURE_TEST_LOOPBACK === '1' })));

// MCP (docs/mcp.md): the key, checked in D1, names its maker and organisation, whose object answers.
worker.all('/api/mcp', async (c) => {
  const { accounts } = await globals(c.env);
  const caller = await authenticateMcp(c.req.raw, accounts);
  if (caller instanceof Response) return caller;
  // A picture is fetched and made here, in the stateless Worker: in the organisation's object it would hold up the
  // one thread its sync and live run on. The object only records it.
  const call = c.req.method === 'POST' ? pictureCall(await c.req.raw.clone().json().catch(() => undefined)) : null;
  if (call) {
    const media = c.env.MEDIA ? r2Storage(c.env.MEDIA as unknown as R2Like) : null;
    const org = c.env.ORG.get(c.env.ORG.idFromName(caller.orgId));
    const keep = async (hash: string, bytes: Uint8Array, type: string) => {
      await media!.put(mediaKey(caller.orgId, hash), bytes); // bytes first, then the row (MEDIA-R6)
      const res = await org.fetch(new Request('https://org/internal/mcp-blob', { method: 'POST', body: JSON.stringify({ hash, type, size: bytes.length }) }));
      // Known already: stored again after its grace period started over, as keepBlob does (media.ts).
      if (((await res.json()) as { known: boolean }).known) await media!.put(mediaKey(caller.orgId, hash), bytes);
    };
    const fetchPicture = webFetchPicture({ allowLoopback: TEST_ISSUER_BUILD && c.env.PICTURE_TEST_LOOPBACK === '1' });
    return c.json(await answerPictureCall(call, caller, { media, fetchPicture }, keep));
  }
  return toOrg(c, caller.orgId, { 'x-user': caller.ctx.userId, 'x-session': caller.sessionId, 'x-role': caller.ctx.role, 'x-org': caller.orgId });
});

worker.all('*', async (c) => {
  const { accounts, auth } = await globals(c.env);
  // With the execution context, so work after an answer (a mail) is kept alive with waitUntil.
  if (!orgPaths.some((p) => c.req.path.startsWith(p))) return auth.fetch(c.req.raw, c.env, c.executionCtx);
  const caller = await authenticate(c.req.raw, accounts, { kiosk: true }); // a kiosk: the organisation's routes and sockets (PERM-R11)
  if (caller instanceof Response) return caller;
  // A video's play token ends with the session (`x-session`).
  return toOrg(c, caller.orgId, { 'x-user': caller.ctx.userId, 'x-session': caller.sessionId, 'x-role': caller.ctx.role, 'x-org': caller.orgId });
});

/** Each hour: every organisation's nightly backup, made by the first run of a day, the files copied a share a run. */
/** The hour's work (worker-hourly.ts): the backups, when the Worker has the buckets, and the subscribed calendars. */
async function hourlyRun(env: Env) {
  const { accounts } = await globals(env);
  const users = async (orgId: string) => (await accounts.members.listUsers(orgId)).flatMap((u) => (u.email ? [{ name: u.name, email: u.email, role: u.role, google: [] }] : []));
  const orgs = await d1Sql(env.DB).all('SELECT id, name FROM orgs ORDER BY id');
  await hourly({ orgs, object: (id) => env.ORG.get(env.ORG.idFromName(id)), backupUsers: env.BACKUPS && env.MEDIA ? users : null, budget: Number(env.BACKUP_BUDGET ?? 15), log });
}

export default { fetch: worker.fetch, scheduled: (_e: ScheduledController, env: Env, ctx: ExecutionContext) => ctx.waitUntil(hourlyRun(env)) } satisfies ExportedHandler<Env>;

/** `SUPER_ADMINS` as a list, or null without it. */
function superAdminsOf(env: Env): string[] | null {
  return env.SUPER_ADMINS ? env.SUPER_ADMINS.split(',').map((e) => e.trim()).filter(Boolean) : null;
}
