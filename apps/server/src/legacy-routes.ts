import { Hono, type Context } from 'hono';
import {
  can,
  DISPLAY_CODE,
  displayCode,
  importableSetting,
  LEGACY_TABLES,
  PRESENTATION_EVENTS_SQL,
  legacyRowsSchema,
  tableByName,
  translationsFit,
  type LegacyImportRefusal,
  type LegacyRow,
  type LegacyRows,
  type TableInfo,
  type TextOwner,
} from '@gp/core';
import { legacyBlobs, legacyRowsProblem } from '@gp/core/core';
import { currentSeq, type OrgStore } from '@gp/sync/server';
import type { Caller } from './auth/index.ts';
import type { Org } from './app.ts';
import type { WatchRegistry } from './watch.ts';

// The import of an export zip, of 1.x (docs/import-from-1x.md) or of 2.0 itself: an admin sends an organisation its
// rows, after its blobs and Bible texts went up through `PUT /api/media/:hash` (a video in parts) and `PUT /api/bibles/:hash`. The rows are
// written in one transaction, so the change log has them and every device pulls them as usual. What the
// organisation has already is kept: a row whose id is there is left out, and so is one removed here since, so a second
// run adds only what is new.

/** A Durable Object binds at most 100 values a statement. */
const MAX_PARAMS = 100;

interface Refused {
  error: LegacyImportRefusal;
  /** The row and why, for the admin who sees the import fail. */
  detail: string;
}

/**
 * The rows whose ids are new. The calendar every organisation starts with (org-schema.ts, schema 35) is the zip's
 * where it was never changed here, so its name and colour come back with its events.
 */
const newRowsSql = (t: TableInfo, rows: number) =>
  `INSERT INTO ${t.name} (${t.columns.join(', ')}) VALUES ${Array.from({ length: rows }, () => `(${t.columns.map(() => '?').join(', ')})`).join(', ')}
    ON CONFLICT (id) DO ${t.name === 'calendars' ? `UPDATE SET ${t.columns.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')} WHERE calendars.updated_at IS NULL` : 'NOTHING'}`;

/** The histories whose `user_id` is the importing admin's: the zip's users are invited, with ids of their own. */
const HISTORIES = new Set(['song_versions', 'event_versions', 'presentation_versions']);

function refusal(store: OrgStore, rows: LegacyRows): Refused | null {
  // The core's checks (core.ts's legacyRowsProblem and legacyBlobs).
  const problem = legacyRowsProblem(rows);
  if (problem) return { error: 'invalid-rows', detail: problem };

  const known = new Set(store.query('SELECT hash FROM media_blobs').map((r) => String(r.hash)));
  const missing = legacyBlobs(rows).named.find(([h]) => !known.has(h));
  if (missing) return { error: 'missing-media', detail: `${missing[1]}: no file ${missing[0]}` };
  const texts = new Set(store.query('SELECT hash FROM bible_blobs').map((r) => String(r.hash)));
  const bible = rows.bibles.find((b) => !texts.has(String(b.content_hash)));
  if (bible) return { error: 'missing-bible', detail: `bibles ${String(bible.id)}: no text ${String(bible.content_hash)}` };
  return null;
}

/**
 * The translations of the slideshows and overlays that are here: one removed here since an earlier import stays removed.
 * Those that would give a slideshow or an overlay more translated text than it may have are left out, all of them, and
 * counted (`noRoom`), so the admin is told.
 */
function textTranslationsToImport(store: OrgStore, rows: LegacyRow[]): { fitting: LegacyRow[]; noRoom: number } {
  const idsOf = (table: string) => store.query(`SELECT id FROM ${table}`).map((r) => String(r.id));
  const owners = { slide: new Set(idsOf('custom_slides')), overlay: new Set(idsOf('overlays')) };
  const there = new Set(idsOf('text_translations'));
  const added = new Map<string, LegacyRow[]>();
  for (const r of rows) {
    const owner = String(r.owner_id);
    if (there.has(String(r.id)) || !owners[r.owner_kind as TextOwner].has(owner)) continue;
    if (!added.has(owner)) added.set(owner, []);
    added.get(owner)!.push(r);
  }
  const ofOwner = 'SELECT element_id, lang, content, source_text FROM text_translations WHERE owner_id = ?';
  const held = (r: Record<string, unknown>) => ({ partId: String(r.element_id), lang: String(r.lang), content: String(r.content), sourceText: String(r.source_text) });
  const fitting = [...added].flatMap(([owner, own]) => (translationsFit([...store.query(ofOwner, [owner]), ...own].map(held)) ? own : []));
  const all = [...added.values()].reduce((n, own) => n + own.length, 0);
  return { fitting, noRoom: all - fitting.length };
}

/** What an import that was made left out, for the admin who made it. */
interface Imported {
  /** The translations of slideshows and overlays there was no room for. */
  textTranslationsLeftOut: number;
}

/**
 * Writes the rows whose ids are new, parents first. A version's `user_id` (HISTORIES) is the importing admin's; an
 * output gets a new code when another output here has its code, or when it is not a code 2.0 uses (1.x let one be
 * typed, "scene"): 2.0's addresses take only its own. Of the settings, only those a change of an Admin's makes, with a
 * value it takes (`importableSetting`): never Uthyrning, a Superadmin's switch.
 */
function importLegacyRows(store: OrgStore, rows: LegacyRows, userId: string): Refused | Imported {
  const refused = refusal(store, rows);
  if (refused) return refused;
  let textTranslationsLeftOut = 0;
  const codes = new Map(store.query('SELECT id, code FROM displays').map((r) => [String(r.code), String(r.id)]));
  const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  const ownThemes = new Set([...rows.themes.map((r) => String(r.id)), ...store.query('SELECT id FROM themes').map((r) => String(r.id))]);
  // A row removed here since an earlier import has a delete in the change log, kept for ever: it stays removed.
  const removedFrom = (t: string) => new Set(store.query("SELECT pk FROM sync_change WHERE tbl = ? AND op = 'del'", [t]).map((r) => String(r.pk)));
  const removedBibles = removedFrom('bibles');
  const bibleLanguages = new Map(
    [...rows.bibles.filter((b) => !removedBibles.has(String(b.id))), ...store.query('SELECT id, language FROM bibles')].map((b) => [String(b.id), typeof b.language === 'string' ? b.language : null]),
  );
  for (const t of LEGACY_TABLES) {
    const info = tableByName.get(t)!;
    const removed = removedFrom(t);
    let all: LegacyRow[] = rows[t].filter((r) => !removed.has(String(r.id)));
    if (HISTORIES.has(t)) all = all.map((r) => ({ ...r, user_id: userId }));
    if (t === 'org_settings') all = all.filter((r) => importableSetting(r, { ownThemes, bibleLanguages }));
    if (t === 'song_part_translations') {
      // The translations of the parts that are here: a part removed here since an earlier import stays removed (above).
      const songOf = new Map(store.query('SELECT id, song_id FROM song_parts').map((r) => [String(r.id), String(r.song_id)]));
      all = all.flatMap((r) => (songOf.has(String(r.part_id)) ? [{ ...r, song_id: songOf.get(String(r.part_id))! }] : []));
    }
    if (t === 'text_translations') ({ fitting: all, noRoom: textTranslationsLeftOut } = textTranslationsToImport(store, all));
    if (t === 'displays') {
      all = all.map((d) => {
        const code = String(d.code);
        return !DISPLAY_CODE.test(code) || (codes.has(code) && codes.get(code) !== d.id) ? { ...d, code: displayCode(random) } : d;
      });
    }
    const per = Math.max(1, Math.floor(MAX_PARAMS / info.columns.length));
    for (let at = 0; at < all.length; at += per) {
      const chunk = all.slice(at, at + per);
      store.query(
        newRowsSql(info, chunk.length),
        chunk.flatMap((r) => info.columns.map((c) => r[c])),
      );
    }
  }
  // A presentation with a date is one of an event (docs/planning.md): the imported ones get theirs, as the upgrade gave.
  store.query(PRESENTATION_EVENTS_SQL);
  return { textTranslationsLeftOut };
}

/**
 * Gives an output whose code another organisation on this server holds a new one, so it is not left out of the
 * index without a word (`WatchRegistry.sync` never takes a code over): its link changes, the rest of it is kept.
 */
async function freeCodes(rows: LegacyRows, orgId: string, watch: WatchRegistry): Promise<LegacyRows> {
  const displays = await Promise.all(
    rows.displays.map(async (d) => {
      const held = await watch.lookup(String(d.code));
      return held && held.orgId !== orgId ? { ...d, code: displayCode((n) => crypto.getRandomValues(new Uint8Array(n))) } : d;
    }),
  );
  return { ...rows, displays };
}

export function legacyRoutes(resolve: (c: Context) => Promise<{ caller: Caller; org: Org } | Response>, watch: WatchRegistry | null) {
  const app = new Hono();

  app.post('/api/import/legacy', async (c) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    const { org, caller } = r;
    if (!can(caller.ctx.role, 'ManageOrganizationSettings')) return c.json({ error: 'forbidden' }, 403);
    const parsed = legacyRowsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'invalid-rows', detail: parsed.error.issues[0]?.path.join(' ') ?? '' }, 400);
    const rows = watch ? await freeCodes(parsed.data, caller.orgId, watch) : parsed.data;
    const imported = await org.queue.run(async () => {
      const before = currentSeq(org.store);
      // A row the database refuses (a constraint, a limit) undoes the whole import and is named, not a 500.
      const result = await org.store
        .transaction(async () => importLegacyRows(org.store, rows, caller.ctx.userId))
        .catch((e: unknown): Refused => ({ error: 'write-failed', detail: e instanceof Error ? e.message : String(e) }));
      const after = currentSeq(org.store);
      if (after > before) org.poke.changed('', after);
      return result;
    });
    if ('error' in imported) return c.json(imported, 400);
    // After the rows are in, not as part of them: a failure here leaves the import done, and the codes are
    // registered again by the next change to an output.
    if (watch) {
      const codes = await org.queue.run(async () => org.store.query('SELECT id, code FROM displays') as { id: string; code: string }[]);
      await watch.sync(caller.orgId, codes).catch(() => undefined);
    }
    return c.json({ ok: true, ...imported });
  });

  return app;
}
