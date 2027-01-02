import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { Miniflare } from 'miniflare';
import { SyncClient, httpTransport, socketProtocols, type Patience,type SyncClientOptions, type Transport } from '@gp/sync/client';
import { openWaSqlite } from '@gp/sync/wa-sqlite-node';
import { newFeaturesOn, type Dump, type MutatorCtx, type NewFeatureList, type Role } from '@gp/core';
import { memoryStorage } from '../src/media.ts';
import type { PptxPages } from '../src/node.ts';
import { openSqlite } from '../src/node-sqlite.ts';
import { startNodeServer } from '@gp/server/node';
import { Core } from '@gp/core/core';

export type AdapterName = 'node' | 'node-sqlite' | 'workers' | 'remote';

/** A running server, whichever runtime is behind it. */
export interface Harness {
  name: AdapterName;
  url: string;
  /** The keys in the media storage (a fake in memory on Node, local R2 in workerd). Not on a remote server. */
  mediaKeys(): Promise<string[]>;
  /** Removes a key from the media storage behind the server's back, as an interrupted clean-up leaves it. */
  dropMedia(key: string): Promise<void>;
  /** Runs a statement in an organisation's database behind the server's back: a setting no page writes yet, a broken text. Not on a remote server. */
  orgSql?(org: string, sql: string, ...params: string[]): Promise<void>;
  /** Runs a statement in the global database the same way. */
  globalSql?(sql: string, ...params: string[]): Promise<void>;
  /** Runs the server's hourly work now: the Worker's trigger, the Node server's timer. */
  hour?(): Promise<void>;
  /** Node only: stops the server and starts it again on the same port and data, as a host restarted mid-Sunday. */
  restart?(): Promise<void>;
  /** Node only: whether any organisation has a live session (`RunningServer.presenting`). */
  presenting?(): Promise<boolean>;
  close(): Promise<void>;
}

const here = fileURLToPath(new URL('.', import.meta.url));
export const POKE_WINDOW_MS = 500;
/** The Worker's name in Miniflare, which its object's binding points at. */
const WORKER = 'gp';

export interface AdapterOptions {
  /** Where the databases are, for a test that opens them between two servers; it removes the folder. Default: a folder of the server's own. */
  dataDir?: string;
  /** Sessions unused for this long are refused (the expiry tests shorten it). */
  sessionIdleMs?: number;
  setupToken?: string;
  /** Sign-in through this fake Google (test/fake-google.ts). Without it, Google is not configured. */
  google?: { url: string; clientId: string; clientSecret: string };
  /** Passkeys: the RP ID and the origins the test authenticator claims. Without it, passkeys are off. */
  passkeys?: { rpId: string; origins: string[] };
  /** How young a session must be to add a login (the staleness tests shorten it). */
  freshSignInMs?: number;
  /** How long a live socket's session is trusted before it is checked again (the revocation tests shorten it). */
  liveSessionCheckMs?: number;
  /** How long a picture blob nothing names is kept. Default: an hour. */
  mediaGraceMs?: number;
  /** Workers only: bundle as `pnpm build:worker` does for a deploy, where a test issuer is not allowed. */
  deployBuild?: boolean;
  /** A built web app to serve beside the API (Node's `webRoot`, the Worker's static assets). */
  webRoot?: string;
  /** Where the server's log events go (none by default); from workerd, a moment after they are written. */
  log?: (event: Record<string, unknown>) => void;
  /** Workers only: the lines workerd writes that Miniflare hands on, which are not all of them. */
  line?: (line: string) => void;
  /** Node only: a PowerPoint deck's renderer, as the desktop host gives one (apps/desktop/src/pptx.ts). */
  pptx?: PptxPages;
  /** The server's setting for the new features (docs/new-features.md; none: it is missing) and the list, a made-up one. */
  newFeatures?: { setting?: string; list: NewFeatureList };
}

/** Puts `list` in place of the features the bundled Worker knows, which it takes from the core itself. */
const withFeatures = (list: NewFeatureList): Plugin => ({
  name: 'made-up-features',
  setup: (b) =>
    b.onLoad({ filter: /packages\/core\/src\/features\.ts$/ }, ({ path }) => ({
      contents: `${readFileSync(path, 'utf8')}\nfor (const name of Object.keys(NEW_FEATURES)) delete NEW_FEATURES[name];\nObject.assign(NEW_FEATURES,${JSON.stringify(list)});`,
      loader: 'ts',
    })),
});

export async function startAdapter(name: AdapterName, opts: AdapterOptions = {}): Promise<Harness> {
  if (name === 'remote') {
    // A deployed Worker on a real Cloudflare account, e.g. https://gp-sync-spike-xxxx.workers.dev.
    const url = process.env.SYNC_REMOTE_URL;
    if (!url) throw new Error('SYNC_REMOTE_URL is not set');
    return { name, url: url.replace(/\/$/, ''), mediaKeys: async () => [], dropMedia: async () => {}, close: async () => {} };
  }
  if (name === 'node' || name === 'node-sqlite') {
    // 'node-sqlite' is the driver the Electron build uses (see apps/desktop).
    const dataDir = opts.dataDir ?? mkdtempSync(join(tmpdir(), 'gp-sync-'));
    const driver = name === 'node' ? 'better-sqlite3' : 'node:sqlite';
    const { google, deployBuild: _, dataDir: kept, newFeatures, ...rest } = opts;
    const media = memoryStorage();
    const start = (port?: number) =>
      startNodeServer({
        dataDir,
        driver,
        port,
        debug: true,
        pokeWindowMs: POKE_WINDOW_MS,
        media,
        pictureTestLoopback: true,
        ...rest,
        newFeatures: newFeatures && (newFeaturesOn(newFeatures.setting, newFeatures.list) as ReadonlySet<never>),
        newFeatureList: newFeatures?.list,
        google: google && { clientId: google.clientId, clientSecret: google.clientSecret, testIssuer: google.url },
        log: rest.log ?? (() => undefined),
      });
    let s = await start();
    /** With the server's own driver: what another SQLite in the same process writes, the server may not see. */
    const runIn = async (file: string, sql: string, params: string[]) => {
      const db = openSqlite(join(dataDir, file), driver);
      try {
        db.run(sql, params);
      } finally {
        db.close();
      }
    };
    return {
      name,
      url: s.url,
      mediaKeys: async () => media.keys(),
      dropMedia: (key) => media.delete(key),
      orgSql: (org, sql, ...params) => runIn(`org-${encodeURIComponent(org)}.sqlite`, sql, params),
      globalSql: (sql, ...params) => runIn('global.sqlite', sql, params),
      hour: () => s.refreshSubscriptions(),
      presenting: () => s.presenting(),
      async restart() {
        await s.close();
        s = await start(s.port);
      },
      async close() {
        await s.close();
        if (!kept) rmSync(dataDir, { recursive: true, force: true });
      },
    };
  }
  // Workers: bundle the Worker and run it in workerd through Miniflare, with a
  // SQLite-backed Durable Object per organisation and a local D1. Nothing is deployed.
  const modulesRoot = join(here, '..', 'dist');
  const { outputFiles } = await build({
    // As in package.json's build:worker for a deploy; test builds may use a fake Google.
    define: { GP_TEST_ISSUER: opts.deployBuild ? 'false' : 'true' },
    minifySyntax: !!opts.deployBuild,
    entryPoints: [join(here, '..', 'src', 'worker.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    external: ['cloudflare:workers'],
    // The picture codecs' WebAssembly beside the bundle, which workerd compiles as wrangler's deploy does.
    loader: { '.wasm': 'copy' },
    plugins: opts.newFeatures ? [withFeatures(opts.newFeatures.list)] : [],
    outfile: join(modulesRoot, 'worker.js'),
    write: false,
    logLevel: 'silent',
  });
  const modules = Object.fromEntries(
    outputFiles.map((f) => [
      relative(modulesRoot, f.path),
      f.path.endsWith('.wasm') ? { type: 'wasm' as const, contents: new Uint8Array(f.contents) } : { type: 'esm' as const, contents: f.text },
    ]),
  );
  const vars = {
    SPIKE_DEBUG: '1',
    POKE_WINDOW_MS: String(POKE_WINDOW_MS),
    // MCP's pictures are served from this machine in the tests (picture-fetch.ts).
    PICTURE_TEST_LOOPBACK: '1',
    ...(opts.newFeatures?.setting !== undefined ? { NEW_FEATURES: opts.newFeatures.setting } : {}),
    ...(opts.mediaGraceMs !== undefined ? { MEDIA_GRACE_MS: String(opts.mediaGraceMs) } : {}),
    ...(opts.setupToken ? { SETUP_TOKEN: opts.setupToken } : {}),
    ...(opts.sessionIdleMs ? { SESSION_IDLE_MS: String(opts.sessionIdleMs) } : {}),
    ...(opts.freshSignInMs ? { FRESH_SIGN_IN_MS: String(opts.freshSignInMs) } : {}),
    ...(opts.liveSessionCheckMs !== undefined ? { LIVE_SESSION_CHECK_MS: String(opts.liveSessionCheckMs) } : {}),
    ...(opts.passkeys ? { PASSKEY_RP_ID: opts.passkeys.rpId, PASSKEY_ORIGINS: opts.passkeys.origins.join(',') } : {}),
    ...(opts.google
      ? { GOOGLE_CLIENT_ID: opts.google.clientId, GOOGLE_CLIENT_SECRET: opts.google.clientSecret, GOOGLE_TEST_ISSUER: opts.google.url }
      : {}),
  };
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: WORKER,
          compatibilityDate: '2026-08-01',
          manifest: { mainModule: 'worker.js', modulesRoot, modules },
          exports: { OrgDurableObject: { type: 'durable-object', storage: 'sqlite' } },
          env: {
            ...Object.fromEntries(Object.entries(vars).map(([k, value]) => [k, { type: 'text' as const, value }])),
            DB: { type: 'd1', id: 'gp-sync-spike-global' },
            MEDIA: { type: 'r2', name: 'gp-media' },
            ORG: { type: 'durable-object', worker: WORKER, exportName: 'OrgDurableObject' },
            // As the wrangler configs' [[ratelimits]].
            PUBLIC_LIMIT: { type: 'rate-limit', namespace: '1001', simple: { limit: 30, period: 60 } },
            ...(opts.webRoot ? { ASSETS: { type: 'assets' as const } } : {}),
          },
          // As wrangler.toml's [assets] with `run_worker_first`: the Worker answers every request.
          ...(opts.webRoot ? { assets: { directory: opts.webRoot, hasUserWorker: true, runWorkerFirst: true, htmlHandling: 'none' as const } } : {}),
        },
      },
    ],
    host: '127.0.0.1',
    port: 0,
    // Not told of to other Workers on this machine (a `wrangler dev`), as it is by default.
    enableDevRegistry: false,
    unsafeInspectDurableObjects: true, // `orgSql`
    ...(opts.dataDir ? { resourcePersistencePath: opts.dataDir } : {}),
    ...(opts.log || opts.line
      ? {
          handleStructuredLogs: ({ message }: { message: string }) => {
            opts.line?.(message);
            if (message.startsWith('{')) opts.log?.(JSON.parse(message) as Record<string, unknown>);
          },
        }
      : {}),
  });
  const url = (await mf.ready).toString().replace(/\/$/, '');
  const bucket = await mf.getR2Bucket('MEDIA');
  return {
    name,
    url,
    mediaKeys: async () => (await bucket.list()).objects.map((o) => o.key),
    dropMedia: (key) => bucket.delete(key),
    orgSql: async (org, sql, ...params) => void (await (await mf.unsafeGetDurableObjectStorage(WORKER, 'OrgDurableObject', { name: org })).exec(sql, ...params)),
    globalSql: async (sql, ...params) => void (await (await mf.getD1Database('DB')).prepare(sql).bind(...params).run()),
    // The Worker's trigger, as wrangler's crons fire it.
    hour: async () => void (await (await mf.getWorker()).scheduled({ cron: '17 * * * *' })),
    close: () => mf.dispose(),
  };
}

/** The file of a stopped server's database under `dir` (`AdapterOptions.dataDir`): an organisation's or the global one, not Miniflare's own. */
export function fileOf(dir: string, which: 'org' | 'global'): string {
  const ours = which === 'org' ? /^org-|OrgDurableObject/ : /^global\.|D1DatabaseObject/;
  const file = readdirSync(dir, { recursive: true }).map(String).find((f) => ours.test(f) && f.endsWith('.sqlite') && basename(f) !== 'metadata.sqlite');
  if (!file) throw new Error(`no ${which} database in ${dir}`);
  return join(dir, file);
}

/** Session tokens the debug route handed out, by server, organisation and user. */
const tokens = new Map<string, string>();
const tokenKey = (h: Harness, org: string, user: string) => `${h.url} ${org} ${user}`;

export function tokenOf(h: Harness, org: string, user: string): string {
  const t = tokens.get(tokenKey(h, org, user));
  if (!t) throw new Error(`no session for ${user} in ${org}; call setRole first`);
  return t;
}

/**
 * A request. `user` and `org` send that user's session token (from
 * `setRole`); `token` sends any bearer token; `headers` adds more.
 */
export async function api<T = unknown>(
  h: Harness,
  method: string,
  path: string,
  opts: { user?: string; org?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const token = opts.token ?? (opts.user && opts.org ? tokenOf(h, opts.org, opts.user) : undefined);
  const res = await fetch(h.url + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

/**
 * Makes `userId` a member of `orgId` with `role` (creating both if needed)
 * through the debug route, and keeps a session token for them. Debug servers only.
 */
/**
 * An invitation of `email` (a new address when absent) with `role`, made by `by`, on a server without mail: its link's
 * token comes back. `role: 'admin'` needs `by` to have signed in within the last few minutes.
 */
export async function invite(h: Harness, by: { token: string }, role: 'user' | 'admin' = 'user', email = `p-${crypto.randomUUID().slice(0, 8)}@x.se`) {
  const r = await api<{ id: string; inviteToken: string }>(h, 'POST', '/api/invitations', { token: by.token, body: { email, role } });
  if (r.status !== 200) throw new Error(`invitation: ${r.status} ${JSON.stringify(r.body)}`);
  return { id: r.body.id, token: r.body.inviteToken, email };
}

export async function setRole(h: Harness, userId: string, orgId: string, role: Role): Promise<string> {
  const r = await api<{ token: string }>(h, 'POST', '/api/debug/session', { body: { userId, orgId, role } });
  if (r.status !== 200) throw new Error(`debug session: ${r.status} ${JSON.stringify(r.body)}`);
  tokens.set(tokenKey(h, orgId, userId), r.body.token);
  return r.body.token;
}

export interface ServerDump {
  tables: Dump;
  changes: { seq: number; tbl: string; pk: string; op: string }[];
}

export async function serverDump(h: Harness, org: string, user: string): Promise<ServerDump> {
  const r = await api<ServerDump>(h, 'GET', '/api/debug/dump', { user, org });
  if (r.status !== 200) throw new Error(`dump: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

/** A simulated network between a device and the server. */
class Net {
  online = true;
  /** The next push reaches the server, but its response is lost. */
  loseNextPushResponse = false;
  /** The next pull reaches the server, but its response is lost. */
  loseNextPullResponse = false;
  /** The next push is sent twice, as a proxy retrying it does; the client gets the second answer. */
  sendNextPushTwice = false;
  /** Paths of every request sent. */
  requests: string[] = [];
}

export interface Device {
  client: SyncClient;
  net: Net;
  user: string;
}

export async function device(
  h: Harness,
  org: string,
  user: string,
  role: Role,
  extra: { protocol?: number; beforePush?: SyncClientOptions['beforePush']; url?: string; patience?: Patience } = {},
): Promise<Device> {
  const net = new Net();
  const http = httpTransport({ baseUrl: extra.url ?? h.url, token: tokenOf(h, org, user), patience: extra.patience });
  const transport: Transport = {
    hurry: () => http.hurry?.(),
    async post(path, body) {
      if (!net.online) throw new Error('offline');
      net.requests.push(path);
      const push = path === '/api/sync/push';
      if (push && net.sendNextPushTwice) {
        net.sendNextPushTwice = false;
        await http.post(path, body);
      }
      const r = await http.post(path, body);
      if (push ? net.loseNextPushResponse : path === '/api/sync/pull' && net.loseNextPullResponse) {
        if (push) net.loseNextPushResponse = false;
        else net.loseNextPullResponse = false;
        throw new Error('connection reset (response lost)');
      }
      return r as never;
    },
  };
  const ctx: MutatorCtx = { userId: user, role };
  const client = await SyncClient.open(await openWaSqlite(), { transport, ctx, core: new Core(), protocol: extra.protocol, beforePush: extra.beforePush });
  return { client, net, user };
}

export function pokeUrl(h: Harness) {
  return h.url.replace(/^http/, 'ws') + '/api/sync/poke';
}

/** The subprotocols that carry a user's credentials on the poke socket. */
export function pokeProtocols(h: Harness, org: string, user: string) {
  return socketProtocols({ token: tokenOf(h, org, user) });
}

export async function waitFor(check: () => Promise<boolean>, timeoutMs: number, everyMs = 5): Promise<number> {
  const start = performance.now();
  for (;;) {
    if (await check()) return performance.now() - start;
    if (performance.now() - start > timeoutMs) throw new Error(`timed out after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, everyMs));
  }
}
