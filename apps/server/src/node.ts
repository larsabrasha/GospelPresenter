import { lookup } from 'node:dns/promises';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { serve, type HttpBindings, type ServerType } from '@hono/node-server';
import { createServer as createHttpsServer } from 'node:https';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type BetterSqlite3 from 'better-sqlite3';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { WebSocketServer, type WebSocket } from 'ws';
import { serverChangeBackfill, serverChangeTriggers, serverSyncDdl, type Poke } from '@gp/core';
import { outputRoutes, syncRoutes, type Org } from './app.ts';
import type { PptxPages } from './pptx-routes.ts';
import { playRoutes } from './video-routes.ts';
import { authenticate, authRoutes, credentials, deviceOf, pairingGuard, isApiPath, WS_PROTOCOL, type Pairing } from './auth/index.ts';
import { newSecret } from './crypto.ts';
import { GoogleOidc, TEST_ISSUER_BUILD, type GoogleConfig } from './google.ts';
import { webFetchPicture } from './picture-fetch.ts';
import { threadPictureMaker } from './picture-thread.ts';
import { Accounts, migrateGlobal, tooManyAttempts, type GlobalSql } from './global/index.ts';
import { LiveHub, type LiveSocket } from './live-hub.ts';
import { authenticateMcp, mcpRoutes } from './mcp.ts';
import { calendarFeedServeRoutes } from './calendar-feed.ts';
import { capBodies } from './body-cap.ts';
import { logServerErrors } from './server-error.ts';
import { endIfGone, LIVE_SESSION_CHECK_MS, liveTokenHash, recheckDue } from './live-session.ts';
import type { MailConfig } from './mail.ts';
import { diskStorage } from './media-disk.ts';
import type { MediaStorage } from './media.ts';
import { PlayTokens } from './play-tokens.ts';
import { forwardedClient, trustedProxies } from './proxy.ts';
import { screenPairRoutes, screenStartRoutes } from './screen-routes.ts';
import { ScreenRegistry } from './screens.ts';
import { isAppPage, staticHeaders } from './static.ts';
import { Passkeys, type PasskeyConfig } from './webauthn.ts';
import { lookupThrottled, WatchRegistry } from './watch.ts';
import { PokeCoalescer, SerialQueue, type OrgStore } from '@gp/sync/server';
import { appCors } from './cors.ts';
import { Core } from '@gp/core/core';

export { mailConfigFrom, type MailConfig } from './mail.ts';
export { signInFromEnv } from './node-env.ts';
export type { PptxPages } from './pptx-routes.ts';

const require = createRequire(import.meta.url);

export type NodeDriver = 'better-sqlite3' | 'node:sqlite';

/** A synchronous SQLite connection, whichever driver opened it. */
interface SqliteFile {
  query(sql: string, params?: unknown[]): Record<string, unknown>[];
  /** The same, each row an array in column order. */
  rows(sql: string, params: unknown[]): unknown[][];
  /** Runs one writing statement and returns the number of rows it changed. */
  run(sql: string, params?: unknown[]): number;
  exec(sql: string): void;
  inTransaction(): boolean;
  close(): void;
}

function openBetterSqlite3(file: string): SqliteFile {
  // Loaded lazily, so a node:sqlite build never needs the native module.
  // better-sqlite3 13 is a Node-API addon: the same binary loads in Node 22 and Electron 45.
  const Database = require('better-sqlite3') as typeof BetterSqlite3;
  const db = new Database(file);
  return {
    query(sql, params = []) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.all(...params) as Record<string, unknown>[];
      stmt.run(...params);
      return [];
    },
    rows(sql, params) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.raw(true).all(...params) as unknown[][];
      stmt.run(...params);
      return [];
    },
    run: (sql, params = []) => db.prepare(sql).run(...params).changes,
    exec: (sql) => void db.exec(sql),
    inTransaction: () => db.inTransaction,
    close: () => db.close(),
  };
}

/** Node's built-in node:sqlite (Electron 45 ships Node 24): an option that needs no native module at all. */
function openNodeSqlite(file: string): SqliteFile {
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(file);
  db.exec('PRAGMA foreign_keys = ON'); // better-sqlite3's default; node:sqlite leaves it off
  const rows = (sql: string, params: unknown[]) => {
    const stmt = db.prepare(sql);
    stmt.setReturnArrays(true);
    return stmt.all(...(params as never[])) as unknown as unknown[][];
  };
  return {
    query: (sql, params = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[],
    rows,
    run: (sql, params = []) => Number(db.prepare(sql).run(...(params as never[])).changes),
    exec: (sql) => db.exec(sql),
    inTransaction: () => db.isTransaction,
    close: () => db.close(),
  };
}

export function openSqlite(file: string, driver: NodeDriver): SqliteFile {
  const f = driver === 'node:sqlite' ? openNodeSqlite(file) : openBetterSqlite3(file);
  f.exec('PRAGMA journal_mode = WAL');
  return f;
}

/** An organisation's SQLite file as an OrgStore. */
export function nodeOrgStore(f: SqliteFile): OrgStore {
  const core = new Core();
  // The schema's migration, in one transaction: a refused database is left as it was.
  f.exec('BEGIN IMMEDIATE');
  try {
    core.runSync('migrateOrgSchema', f.rows);
    f.exec('COMMIT');
  } catch (e) {
    if (f.inTransaction()) f.exec('ROLLBACK');
    throw e;
  }
  for (const s of [...serverSyncDdl, ...serverChangeTriggers(), ...serverChangeBackfill()]) f.exec(s);
  // After the change triggers, so the default labels sync like any change (SONG-R47).
  core.runSync('seedLabels', f.rows);
  return {
    query: f.query,
    rows: f.rows,
    core,
    // better-sqlite3's own db.transaction() refuses async functions. Instead an
    // explicit BEGIN/COMMIT around the awaited mutator: safe because the
    // caller's SerialQueue lets nothing else touch this connection meanwhile,
    // and the core awaits only this connection's synchronous queries.
    async transaction(fn) {
      f.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        f.exec('COMMIT');
        return result;
      } catch (e) {
        if (f.inTransaction()) f.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

/** The global SQLite file as `GlobalSql`. Every call is synchronous underneath, so a batch cannot interleave with anything. */
export function nodeGlobalSql(f: SqliteFile): GlobalSql {
  return {
    all: async (sql, params) => f.query(sql, params),
    run: async (sql, params) => f.run(sql, params),
    async batch(statements) {
      f.exec('BEGIN IMMEDIATE');
      try {
        const changes = statements.map(([sql, params]) => f.run(sql, params));
        f.exec('COMMIT');
        return changes;
      } catch (e) {
        if (f.inTransaction()) f.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

export interface NodeServerOptions {
  dataDir: string;
  /** better-sqlite3 (default) or Node's built-in node:sqlite (used inside Electron). */
  driver?: NodeDriver;
  port?: number;
  hostname?: string;
  pokeWindowMs?: number;
  debug?: boolean;
  /** A built web app to serve from the same origin, as the desktop does for tablets on the LAN. */
  webRoot?: string;
  /**
   * Where picture blobs are kept (D31): a folder, `{dataDir}/media` by
   * default. Pass another storage to keep them elsewhere (tests, later S3).
   */
  media?: MediaStorage;
  /** How long a picture blob nothing names is kept: an hour (tests shorten it). */
  mediaGraceMs?: number;
  /** Test builds only (GP_TEST_ISSUER): MCP may fetch a picture from this machine, which the tests serve it from. */
  pictureTestLoopback?: boolean;
  /**
   * The bundled picture worker (picture-worker.ts), where MCP's pictures are made off the server's thread; without it,
   * on it (the tests, a server run from source).
   */
  pictureWorker?: string;
  /** Draws a PowerPoint deck's pages (the desktop host runs crates/gp-pptx); without it, decks come in as PDF only. */
  pptx?: PptxPages;
  /** What first-run setup must be given (D19). Without one, a random one is made at start; see `RunningServer.setupToken`. */
  setupToken?: string;
  /** Refuse every API request from a device that is not paired (the desktop host). */
  pairing?: Pairing;
  sessionIdleMs?: number;
  /** The Superadmins' addresses (`AccountOptions.superAdmins`); absent on a desktop host, where the mark setup gave counts. */
  superAdmins?: readonly string[];
  /** Sign-in with Google. */
  google?: GoogleConfig;
  /** E-mail through Resend (`mailConfigFrom`): invites by mail and "Glömt hur du loggar in?". */
  mail?: MailConfig | null;
  /**
   * Passkeys: the RP ID and the origins ceremonies may come from. Without it
   * and without Google nobody can sign in or set up; paired devices and
   * existing sessions still work.
   */
  passkeys?: PasskeyConfig;
  /** How young a session must be to add a login (tests shorten it). */
  freshSignInMs?: number;
  /** How long a live socket's session is trusted before its next message checks it (`LIVE_SESSION_CHECK_MS`; tests shorten it). */
  liveSessionCheckMs?: number;
  /**
   * Also serve over https, with a certificate the operator provides (PEM),
   * on its own port and address: on a desktop host, the LAN gets https while
   * the host's own window keeps http on 127.0.0.1. A device that trusts the
   * certificate is then a secure context (OPFS, Web Crypto). See docs/lan-https-and-addresses.md,
   * "https on the LAN".
   */
  tls?: { key: string | Buffer; cert: string | Buffer; port?: number; hostname?: string };
  /**
   * Reverse proxies (addresses or CIDR blocks) whose `X-Forwarded-For` names
   * the client, for the throttles and the host's own sign-in. Without them the
   * header is ignored. See docs/lan-https-and-addresses.md, "Behind a reverse proxy".
   */
  trustedProxies?: string[];
  /** Where refused sign-ins are reported (JSON on stderr by default). */
  log?: (event: Record<string, unknown>) => void;
}

export interface RunningServer {
  url: string;
  port: number;
  /** The https listener, when `tls` was given. */
  tls: { url: string; port: number } | null;
  /** While setup is not finished: the token it needs. Null once someone has signed in. */
  setupToken: string | null;
  close(): Promise<void>;
}

/** The whole server on Node: Hono over HTTP, one SQLite file per organisation plus a global one, `ws` pokes. */
export async function startNodeServer(opts: NodeServerOptions): Promise<RunningServer> {
  const driver = opts.driver ?? 'better-sqlite3';
  mkdirSync(opts.dataDir, { recursive: true });
  const globalFile = openSqlite(join(opts.dataDir, 'global.sqlite'), driver);
  const globalSql = nodeGlobalSql(globalFile);
  await migrateGlobal(globalSql);
  const accounts = new Accounts(globalSql, { sessionIdleMs: opts.sessionIdleMs, superAdmins: opts.superAdmins });
  const watch = new WatchRegistry(globalSql);
  const screens = new ScreenRegistry(globalSql);
  const playTokens = new PlayTokens(globalSql);
  const setupToken = opts.setupToken ?? newSecret('gpst_');
  const orgs = new Map<string, Org & { file: SqliteFile; sockets: Map<WebSocket, string>; live: LiveHub; liveSockets: Map<WebSocket, LiveSocket> }>();

  // Synchronous, so two requests can never open the same organisation twice.
  function openOrg(orgId: string) {
    let org = orgs.get(orgId);
    if (!org) {
      const file = openSqlite(orgFile(orgId), driver);
      const sockets = new Map<WebSocket, string>();
      const poke = new PokeCoalescer((exclude, seq) => {
        const msg = JSON.stringify({ type: 'poke', seq } satisfies Poke);
        for (const [ws, clientId] of sockets) if (clientId !== exclude) ws.send(msg);
      }, opts.pokeWindowMs);
      const store = nodeOrgStore(file);
      const liveSockets = new Map<WebSocket, LiveSocket>();
      const queue = new SerialQueue();
      const live = new LiveHub(
        store,
        () => [...liveSockets.values()],
        Date.now,
        (ids) => void screens.release(ids).catch(() => undefined),
        (fn, ms) => setTimeout(() => void queue.run(async () => fn()).catch(() => undefined), ms),
      );
      org = { file, store, queue, poke, sockets, live, liveSockets };
      orgs.set(orgId, org);
    }
    return org;
  }

  const media = opts.media ?? diskStorage(join(opts.dataDir, 'media'));
  const orgFile = (orgId: string) => join(opts.dataDir, `org-${encodeURIComponent(orgId)}.sqlite`);
  /** A deleted organisation's file and files: its sockets are closed, its database closed and removed, its media removed. */
  async function dropOrg(orgId: string) {
    const org = orgs.get(orgId);
    if (org) {
      for (const ws of [...org.sockets.keys(), ...org.liveSockets.keys()]) ws.terminate();
      org.live.dispose();
      org.file.close();
      orgs.delete(orgId);
    }
    for (const f of [orgFile(orgId), `${orgFile(orgId)}-wal`, `${orgFile(orgId)}-shm`]) rmSync(f, { force: true });
    await media.deleteAll(`org/${orgId}/`);
  }

  const google = opts.google ? new GoogleOidc(opts.google) : null;
  const passkeys = opts.passkeys ? new Passkeys(opts.passkeys) : null;
  const proxies = opts.trustedProxies?.length ? trustedProxies(opts.trustedProxies) : null;
  const socketAddress = (c: Context) => (c.env as HttpBindings).incoming.socket.remoteAddress ?? 'unknown';
  const clientAddress = proxies ? (c: Context) => forwardedClient(socketAddress(c), c.req.header('x-forwarded-for'), proxies) : socketAddress;
  const app = new Hono<{ Bindings: HttpBindings }>();
  const log = opts.log ?? ((e: Record<string, unknown>) => void process.stderr.write(JSON.stringify(e) + '\n'));
  logServerErrors(app, log);
  // The phone app's calls, before any guard: a preflight carries no credentials (cors.ts).
  app.use('/api/*', appCors());
  app.use('/api/*', capBodies); // every body, before any route reads it (body-cap.ts)
  if (opts.pairing) app.use('*', pairingGuard(accounts, opts.pairing, clientAddress));
  app.route(
    '/',
    authRoutes({
      accounts,
      setupToken,
      clientAddress,
      google,
      passkeys,
      freshSignInMs: opts.freshSignInMs,
      mail: opts.mail ?? null,
      dropOrgData: dropOrg,
      pairing: opts.pairing,
      debug: opts.debug,
      log,
    }),
  );
  // Public outputs and saved screens are found by their code, temporary screens by their id (spec 04 §5, §6).
  for (const kind of ['watch', 'display'] as const) {
    app.route(
      '/',
      outputRoutes(kind, async (c, code) => {
        const t = await lookupThrottled(watch, accounts, code, clientAddress(c));
        if (t && 'lockedUntil' in t) return tooManyAttempts(t.lockedUntil, Date.now());
        if (!t) return null;
        const org = openOrg(t.orgId);
        return { org, live: org.live, orgId: t.orgId, orgName: t.orgName, displayId: t.displayId, code };
      }, media),
    );
  }
  app.route(
    '/',
    outputRoutes('screen', async (_c, id) => {
      const t = await screens.orgOf(id);
      if (!t) return null;
      const org = openOrg(t.orgId);
      return { org, live: org.live, orgId: t.orgId, orgName: t.orgName, displayId: id, code: id };
    }, media),
  );
  // A video's `<video src>`: the token names the organisation and the blob (TODO.md "Video").
  app.route(
    '/',
    playRoutes(async (_c, token, hash) => {
      const orgId = await playTokens.orgOf(token, hash);
      return orgId ? { org: openOrg(orgId), orgId } : null;
    }, media),
  );
  const resolveCaller = async (c: Context) => {
    const caller = await authenticate(c.req.raw, accounts);
    if (caller instanceof Response) return caller;
    return { caller, org: openOrg(caller.orgId) };
  };
  // A calendar feed's secret names its organisation (docs/planning.md, "Calendar feeds").
  app.route(
    '/',
    calendarFeedServeRoutes(async (_c, secret) => {
      const feed = await accounts.calendarFeeds.resolve(secret);
      return feed ? { org: openOrg(feed.orgId), feed } : null;
    }, opts.mail?.appUrl),
  );
  // An MCP key names its organisation as a session does (docs/mcp.md).
  app.route(
    '/',
    mcpRoutes(async (c) => {
      const caller = await authenticateMcp(c.req.raw, accounts);
      return caller instanceof Response ? caller : { caller, org: openOrg(caller.orgId) };
    }, log, {
      media,
      // On Node the host name's addresses are looked up first: a desktop host sits in the church's own network.
      fetchPicture: webFetchPicture({
        resolve: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
        allowLoopback: TEST_ISSUER_BUILD && !!opts.pictureTestLoopback,
      }),
      makePicture: opts.pictureWorker ? threadPictureMaker(opts.pictureWorker) : undefined,
    }),
  );
  app.route('/', screenStartRoutes({ screens, accounts, clientAddress }));
  app.route('/', screenPairRoutes(resolveCaller, { screens, accounts, clientAddress }));
  app.route(
    '/',
    syncRoutes(resolveCaller, {
      debug: !!opts.debug,
      media,
      mediaGraceMs: opts.mediaGraceMs,
      watch,
      playTokens,
      pptx: opts.pptx,
    }),
  );
  if (opts.webRoot) {
    app.use('/*', async (c, next) => {
      if (isApiPath(c.req.path)) return c.json({ error: 'not-found' }, 404);
      await next();
      for (const [k, v] of Object.entries(staticHeaders(c.req.path))) c.header(k, v);
    });
    // Cloudflare's header rules (web/public/_headers) are no file to serve.
    app.get('/_headers', (c) => c.notFound());
    app.use('/*', serveStatic({ root: opts.webRoot }));
    app.get('*', (c, next) => (isAppPage(c.req.path) ? serveStatic({ root: opts.webRoot, path: 'index.html' })(c, next) : next()));
  }

  const listening = (srv: ServerType) => new Promise<void>((resolve) => (srv.listening ? resolve() : srv.once('listening', () => resolve())));
  const server = serve({ fetch: app.fetch, port: opts.port ?? 0, hostname: opts.hostname ?? '127.0.0.1' });
  await listening(server);
  // The same app over https, for the LAN (docs/lan-https-and-addresses.md, "https on the LAN").
  const secure = opts.tls
    ? serve({
        fetch: app.fetch,
        port: opts.tls.port ?? 0,
        hostname: opts.tls.hostname ?? '127.0.0.1',
        createServer: createHttpsServer,
        serverOptions: { key: opts.tls.key, cert: opts.tls.cert },
      })
    : null;
  if (secure) await listening(secure);

  // Credentials arrive as subprotocols (see `credentials`); the answer names only WS_PROTOCOL.
  const wss = new WebSocketServer({ noServer: true, handleProtocols: (offered) => (offered.has(WS_PROTOCOL) ? WS_PROTOCOL : false) });
  const onUpgrade = async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(url, { headers });
    if (url.pathname !== '/api/sync/poke' && url.pathname !== '/api/live/socket') return void socket.destroy();
    if (opts.pairing && !(await deviceOf(request, accounts, opts.pairing))) return void socket.destroy();
    const caller = await authenticate(request, accounts);
    if (caller instanceof Response) return void socket.destroy();
    const org = openOrg(caller.orgId);
    if (url.pathname === '/api/live/socket') {
      // Live sessions (spec 04): every call runs in the organisation's queue, never inside a mutation.
      const tokenHash = await liveTokenHash(credentials(request).token);
      return void wss.handleUpgrade(req, socket, head, (ws) => {
        const s: LiveSocket = { id: crypto.randomUUID(), userId: caller.ctx.userId, role: caller.ctx.role, owns: [], send: (m) => ws.send(m) };
        org.liveSockets.set(ws, s);
        // A failure here is a closing server: the socket is going with it.
        const run = (fn: () => void) => void org.queue.run(fn).catch(() => undefined);
        run(() => org.live.opened(s));
        let checkedAt = Date.now();
        ws.on('message', (data) => {
          run(() => org.live.message(s, String(data)));
          if (!recheckDue(checkedAt, opts.liveSessionCheckMs ?? LIVE_SESSION_CHECK_MS)) return;
          checkedAt = Date.now();
          void endIfGone(accounts, tokenHash, caller.ctx, (code, reason) => ws.close(code, reason));
        });
        ws.on('close', () => {
          org.liveSockets.delete(ws);
          run(() => org.live.closed(s));
        });
      });
    }
    const clientId = url.searchParams.get('clientId') ?? '';
    wss.handleUpgrade(req, socket, head, (ws) => {
      org.sockets.set(ws, clientId);
      ws.on('close', () => org.sockets.delete(ws));
    });
  };
  server.on('upgrade', onUpgrade);
  secure?.on('upgrade', onUpgrade);

  const port = (server.address() as AddressInfo).port;
  const local = (h: string | undefined) => (h && h !== '0.0.0.0' ? h : '127.0.0.1');
  const tlsPort = secure ? (secure.address() as AddressInfo).port : null;
  return {
    port,
    url: `http://${local(opts.hostname)}:${port}`,
    tls: secure && tlsPort ? { port: tlsPort, url: `https://${local(opts.tls?.hostname)}:${tlsPort}` } : null,
    setupToken: (await accounts.members.setupDone()) ? null : setupToken,
    async close() {
      for (const c of wss.clients) c.terminate();
      wss.close();
      for (const srv of secure ? [server, secure] : [server]) {
        (srv as { closeAllConnections?: () => void }).closeAllConnections?.();
        await new Promise<void>((r) => srv.close(() => r()));
      }
      for (const o of orgs.values()) {
        o.live.dispose();
        o.file.close();
      }
      globalFile.close();
    },
  };
}
