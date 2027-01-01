import { runMutation, type Core, type Rows } from '@gp/core/core';
import {
  guestRows,
  isMutatorName,
  MUTATOR_VERSIONS,
  SerialQueue,
  MutationError,
  PROTOCOL_VERSION,
  PUSH_MAX,
  safeError,
  SCHEMA_VERSION,
  tableByName,
  tableInfo,
  type Kept,
  type MutationResult,
  type MutatorCtx,
  type PatchOp,
  type PullRequest,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  type UpdateRequired,
} from '@gp/core';

export { SerialQueue };

/** Oldest wire protocol this server still serves. */
export const MIN_PROTOCOL = 1;
/** Changes per pull page. A fresh device's first pull of a library is tens of thousands; pages of 500 made it 40 round trips. */
export const PULL_PAGE = 5000;

/**
 * A pull page ends once its rows, as JSON, pass this many characters, however few changes it holds: a page of large rows
 * (slideshows) is not read whole into memory. Always at least one row a page; the rest come in the next.
 */
export const PULL_BYTES = 4_000_000;

/** Ids named in one read of a page's rows: a Durable Object binds at most 100 values a statement. */
const READ_CHUNK = 100;

type Row = Record<string, unknown>;

/**
 * One organisation's database, as each runtime provides it. Both server
 * drivers (better-sqlite3, DO SQLite) are synchronous, so `query` is too.
 */
export interface OrgStore {
  query(sql: string, params?: unknown[]): Row[];
  /** The same as `query`, each row an array in column order: what the Rust core reads. */
  rows(sql: string, params: unknown[]): Rows;
  /** The Rust core's WASM, which runs every mutator. */
  core: Core;
  /**
   * Runs `fn` atomically: all of its writes commit, or none do if it throws.
   * `fn` is async (a mutator) but awaits only this store's queries.
   */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

export type SyncResult<T> = { status: 200; body: T } | { status: 400 | 403 | 426; body: object };

function updateRequired(detail: string): SyncResult<never> {
  const body: UpdateRequired = { error: 'update-required', minimumProtocol: MIN_PROTOCOL, detail };
  return { status: 426, body };
}

function checkVersion(protocol: unknown, schemaVersion: unknown): SyncResult<never> | null {
  if (typeof protocol !== 'number' || protocol < MIN_PROTOCOL) return updateRequired(`protocol ${protocol}`);
  if (protocol > PROTOCOL_VERSION) return { status: 400, body: { error: 'server-too-old' } };
  if (schemaVersion !== SCHEMA_VERSION) return updateRequired(`schema ${schemaVersion}`);
  return null;
}

export function currentSeq(store: OrgStore): number {
  return Number(store.query('SELECT coalesce(max(seq), 0) AS s FROM sync_change')[0]!.s);
}

function clientRow(store: OrgStore, clientId: string) {
  return store.query('SELECT user_id, last_mutation_id FROM sync_client WHERE client_id = ?', [clientId])[0] as { user_id: string; last_mutation_id: number } | undefined;
}

/** What the client is told of a change that failed: a refusal's code, or what went wrong. */
const errorOf = (e: unknown) => (e instanceof MutationError ? e.code : `error: ${(e as Error).message}`);

/**
 * The same of what a refused change was to keep (`MutationError.keep`) and could not: never the error's own words, as
 * Drizzle's hold every value of the statement, here the whole song, and a bug report carries what the client is told.
 * What went wrong is its cause's code, as a log has it: `error: not kept (Error, disk-full)`.
 */
function notKept(e: unknown): string {
  if (e instanceof MutationError) return e.code;
  const { error, code } = safeError(e instanceof Error && e.cause !== undefined ? e.cause : e);
  return `error: not kept (${error}, ${code})`;
}

/**
 * Applies a push. Each mutation runs in its own transaction together with the
 * client's new last mutation id (Replicache's atomicity rule). A mutation that
 * throws is rolled back, recorded, and still consumed (SYNC-R28).
 * The caller serialises pushes per organisation.
 */
export async function handlePush(store: OrgStore, ctx: MutatorCtx, req: PushRequest): Promise<SyncResult<PushResponse>> {
  const bad = checkVersion(req.protocol, req.schemaVersion);
  if (bad) return bad;
  // Every mutator is still at its first version, the oldest taken (MUTATOR_VERSIONS).
  for (const m of req.mutations) {
    if (isMutatorName(m.name) && m.v < MUTATOR_VERSIONS[m.name]) return updateRequired(`${m.name} v${m.v}`);
  }

  const existing = clientRow(store, req.clientId);
  if (existing && existing.user_id !== ctx.userId) return { status: 403, body: { error: 'client-belongs-to-another-user' } };
  if (!existing) {
    store.query('INSERT INTO sync_client (client_id, user_id, last_mutation_id, last_seen) VALUES (?, ?, 0, ?)', [req.clientId, ctx.userId, Date.now()]);
  }
  let last = existing?.last_mutation_id ?? 0;
  let applied = 0;
  const results: MutationResult[] = [];
  const kept = new Map<string, Kept>();
  const setLast = (id: number) => store.query('UPDATE sync_client SET last_mutation_id = ?, last_seen = ? WHERE client_id = ?', [id, Date.now(), req.clientId]);

  for (const m of req.mutations) {
    if (m.id <= last) continue; // already applied: a retry after a lost response
    if (applied === PUSH_MAX) break; // the rest wait for the next push (PUSH_MAX)
    applied++;
    if (m.id > last + 1) return { status: 400, body: { error: 'mutation-gap', expected: last + 1, got: m.id } };
    try {
      if (!isMutatorName(m.name)) throw new MutationError('unknown-mutator', m.name);
      if (m.v > MUTATOR_VERSIONS[m.name]) throw new MutationError('unknown-version', `${m.name} v${m.v}`);
      await store.transaction(async () => {
        await runMutation(store, m.name, m.args, { ...ctx, now: Date.now(), device: req.clientId }); // the server's clock (see MutatorCtx)
        setLast(m.id);
      });
    } catch (e) {
      const keep = e instanceof MutationError ? e.keep : undefined;
      let error = errorOf(e);
      const refuse = (keeping?: typeof keep) =>
        store.transaction(async () => {
          const done = await keeping?.();
          store.query('INSERT OR REPLACE INTO sync_mutation_result (client_id, mutation_id, error) VALUES (?, ?, ?)', [req.clientId, m.id, error]);
          setLast(m.id);
          if (done) kept.set(done.of, done);
        });
      // What could not be kept is not told of as kept, and never holds the queue up.
      await refuse(keep).catch((failed: unknown) => {
        if (!keep) throw failed;
        error = notKept(failed);
        return refuse();
      });
      results.push({ id: m.id, error });
    }
    last = m.id;
  }
  // One that fails here loses nothing: what it settles is kept already.
  for (const { settle } of kept.values()) await store.transaction(() => settle(Date.now())).catch(() => undefined);
  return { status: 200, body: { lastMutationId: last, results } };
}

function scopeOf(ctx: MutatorCtx): string {
  // A change of role or schema invalidates the client's copy: the next pull is a reset.
  return `s${SCHEMA_VERSION}.${ctx.role}`;
}

type Change = { seq: number; tbl: string; pk: string; op: 'put' | 'del' };

/** `fn` on each chunk of `ids` one statement may name, with the chunk's `?, ?, …`. */
function inChunks(ids: string[], fn: (chunk: string[], marks: string) => void) {
  for (let at = 0; at < ids.length; at += READ_CHUNK) {
    const chunk = ids.slice(at, at + READ_CHUNK);
    fn(chunk, chunk.map(() => '?').join(', '));
  }
}

/** The ids of `changes`' puts, by table. */
function putIds(changes: Change[]): Map<string, string[]> {
  const wanted = new Map<string, Set<string>>();
  for (const c of changes) if (c.op === 'put' && tableByName.has(c.tbl)) (wanted.get(c.tbl) ?? wanted.set(c.tbl, new Set()).get(c.tbl)!).add(c.pk);
  return new Map([...wanted].map(([tbl, ids]) => [tbl, [...ids]]));
}

/**
 * About how long each put's row of `changes` is as JSON, by table and id: its values' lengths and its column names,
 * summed in SQL, so no row is held to measure it. A row gone has none.
 */
function rowSizes(store: OrgStore, changes: Change[]): Map<string, Map<string, number>> {
  const sizes = new Map<string, Map<string, number>>();
  for (const [tbl, ids] of putIds(changes)) {
    const { columns } = tableByName.get(tbl)!;
    const length = columns.map((c) => `coalesce(length(${c}), 4)`).join(' + ');
    const names = columns.reduce((n, c) => n + c.length + 4, 2);
    const byId = new Map<string, number>();
    inChunks(ids, (chunk, marks) => {
      for (const r of store.query(`SELECT id, ${length} AS n FROM ${tbl} WHERE id IN (${marks})`, chunk)) byId.set(String(r.id), Number(r.n) + names);
    });
    sizes.set(tbl, byId);
  }
  return sizes;
}

/** Each put's row of `changes` as it is now, by table and id: one query per table and chunk, not one per row. */
function readRows(store: OrgStore, changes: Change[]): Map<string, Map<string, Row>> {
  const rows = new Map<string, Map<string, Row>>();
  for (const [tbl, ids] of putIds(changes)) {
    const byId = new Map<string, Row>();
    inChunks(ids, (chunk, marks) => {
      for (const row of store.query(`SELECT * FROM ${tbl} WHERE id IN (${marks})`, chunk)) byId.set(String(row.id), row);
    });
    rows.set(tbl, byId);
  }
  return rows;
}

/** How many of `changes` a page sends: all, or up to the one whose row takes it past PULL_BYTES (at least one). */
function pageLength(store: OrgStore, changes: Change[]): number {
  let bytes = 0;
  for (let at = 0; at < changes.length; at += READ_CHUNK) {
    const chunk = changes.slice(at, at + READ_CHUNK);
    const sizes = rowSizes(store, chunk);
    for (const [i, c] of chunk.entries()) {
      bytes += c.op === 'put' ? (sizes.get(c.tbl)?.get(c.pk) ?? 0) : 0;
      if (bytes >= PULL_BYTES) return at + i + 1;
    }
  }
  return changes.length;
}

/** Reads one page of changes after the cookie. Synchronous, so it sees one consistent state. */
export function handlePull(store: OrgStore, ctx: MutatorCtx, req: PullRequest): SyncResult<PullResponse> {
  const bad = checkVersion(req.protocol, req.schemaVersion);
  if (bad) return bad;
  const scope = scopeOf(ctx);
  const [seqText, cookieScope] = (req.cookie ?? '').split(':');
  const clear = cookieScope !== scope;
  const since = clear ? 0 : Number(seqText);

  const changes = store.query('SELECT seq, tbl, pk, op FROM sync_change WHERE seq > ? ORDER BY seq LIMIT ?', [since, PULL_PAGE + 1]) as Change[];
  const counted = changes.slice(0, PULL_PAGE);
  // Each put sends the row as it is now (none if deleted since), as far as the page's budget goes.
  const page = counted.slice(0, pageLength(store, counted));
  const more = changes.length > page.length;
  const rows = readRows(store, page);

  const patch: PatchOp[] = [];
  for (const c of page) {
    if (!tableByName.has(c.tbl)) continue;
    if (c.op === 'del') {
      // A client that is starting from empty does not need delete markers.
      if (!clear) patch.push({ op: 'del', tbl: c.tbl, pk: c.pk });
      continue;
    }
    const row = rows.get(c.tbl)?.get(c.pk);
    if (row) patch.push({ op: 'put', tbl: c.tbl, row });
  }

  // A client's results are its user's alone (as a push checks); those it has seen, at or below its lastMutationId, go.
  const client = clientRow(store, req.clientId);
  const own = client !== undefined && client.user_id === ctx.userId;
  const seen = req.lastMutationId ?? 0;
  if (own) store.query('DELETE FROM sync_mutation_result WHERE client_id = ? AND mutation_id <= ?', [req.clientId, seen]);
  const results = own
    ? (store.query('SELECT mutation_id AS id, error FROM sync_mutation_result WHERE client_id = ? AND mutation_id > ? ORDER BY mutation_id', [req.clientId, seen]) as unknown as MutationResult[])
    : [];
  const lastMutationId = own ? client.last_mutation_id : 0;
  const endSeq = page.length ? page[page.length - 1]!.seq : since;
  return { status: 200, body: { cookie: `${endSeq}:${scope}`, lastMutationId, clear, patch, more, results } };
}

/** Debug: every synced table, sorted, plus the change log. Used to compare databases. */
export function dump(store: OrgStore) {
  const tables: Record<string, Row[]> = {};
  for (const t of tableInfo) tables[t.name] = store.query(`SELECT * FROM ${t.name} ORDER BY id`);
  const changes = store.query('SELECT seq, tbl, pk, op FROM sync_change ORDER BY seq');
  return { tables, changes };
}

/**
 * Coalesces pokes (SYNC-R38): the first change of a quiet spell is announced at
 * once; what follows within the window is announced once, at its end, which
 * starts a new window. At most two pokes a window. The writer that caused the
 * change is not poked, unless another writer changed the same organisation in
 * the same window (SYNC-R39).
 */
export class PokeCoalescer {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private origins = new Set<string>();
  private seq = 0;
  constructor(
    private send: (exclude: string | null, seq: number) => void,
    private windowMs = 500,
  ) {}
  changed(origin: string, seq: number) {
    this.seq = Math.max(this.seq, seq);
    if (this.timer) {
      this.origins.add(origin);
      return;
    }
    this.send(origin, this.seq);
    this.timer = setTimeout(() => this.flush(), this.windowMs);
  }
  private flush() {
    this.timer = undefined;
    if (!this.origins.size) return;
    const exclude = this.origins.size === 1 ? [...this.origins][0]! : null;
    this.origins.clear();
    this.send(exclude, this.seq);
    this.timer = setTimeout(() => this.flush(), this.windowMs);
  }
}

/**
 * A guest's pull (spec 01 PERM-R12): the rows its presentation needs, never the change log, whole each time the
 * organisation's seq moved, the client's copy cleared; an empty patch while it has not. The cookie names the
 * presentation, so a guest who took over another starts again from empty. A guest pushes nothing, so has no results.
 */
export function handleGuestPull(store: OrgStore, presentationId: string, req: PullRequest): SyncResult<PullResponse> {
  const bad = checkVersion(req.protocol, req.schemaVersion);
  if (bad) return bad;
  const seq = currentSeq(store);
  const cookie = `${seq}:s${SCHEMA_VERSION}.g.${presentationId}`;
  const same = req.cookie === cookie;
  const patch: PatchOp[] = same ? [] : guestRows((sql, params) => store.query(sql, params), presentationId).rows.flatMap(([tbl, rows]) => rows.map((row): PatchOp => ({ op: 'put', tbl, row })));
  return { status: 200, body: { cookie, lastMutationId: 0, clear: !same, patch, more: false, results: [] } };
}
