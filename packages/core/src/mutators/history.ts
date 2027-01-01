import { and, asc, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { SONG_VERSION_LIMIT, SONG_VERSION_WINDOW_MS, parseSongSnapshot, type SongSnapshot } from '../mutation.ts';
import { z } from 'zod';
import type { SeenPart } from '../protocol.ts';
import { labels, songArrangements, songPartTranslations, songParts, songs, songVersions } from '../schema.ts';
import { parsePartIds } from '../slides.ts';
import { translationId, translationSchema, translationsFit, type TranslationRow } from '../translations.ts';
import { id, MutationError, requirePermission, type MutatorCtx, type Tx, isNewArrangement, keepOriginal } from './base.ts';
import { ensureLabel, labelWith } from './labels.ts';
import { renameSongItems } from './presentations.ts';
import { keepVersion, type VersionRows } from './versions.ts';

// Song history (spec 02 SONG-R20–R23 as decided in D9 and on 2026-10-31). Before the server runs a
// change to a song, it keeps the song as it was: the whole song, so a restore brings back its fields,
// its parts with their ids and translations and its arrangements, which then still name those parts. Changes by one
// person within 30 minutes of the song's newest version make no new one; a change by someone else
// does, so an edit from a device that was offline never hides another's text (SONG-R24). A change of a translation
// makes none within the 30 minutes whoever made the newest (SONG-R63). Clients do not write versions: they come
// with the sync. A text whose part is gone is kept as a version too (`keepGoneText`).

/** At most this many versions per song; the oldest go (SONG-R21). */

/** A person's changes within this long of the newest version add none (SONG-R20). */


/** The song's translations, as a version keeps them. */
export function songTranslations(tx: Tx, songId: string): Promise<TranslationRow[]> {
  const { partId, lang, content, sourceText } = songPartTranslations;
  return tx.select({ partId, lang, content, sourceText }).from(songPartTranslations).where(eq(songPartTranslations.songId, songId)).orderBy(asc(songPartTranslations.id));
}

/** The song as it is where this runs, or null if it is gone. Keys in a fixed order, so equal songs give equal JSON. */
async function snapshotOf(tx: Tx, songId: string): Promise<SongSnapshot | null> {
  const [s] = await tx.select().from(songs).where(eq(songs.id, songId));
  if (!s) return null;
  const parts = await tx
    .select({ id: songParts.id, labelId: songParts.labelId, labelText: labels.text, labelColor: labels.color, content: songParts.content })
    .from(songParts)
    .leftJoin(labels, eq(labels.id, songParts.labelId))
    .where(eq(songParts.songId, songId))
    .orderBy(asc(songParts.sort), asc(songParts.id));
  const arrangements = await tx.select().from(songArrangements).where(eq(songArrangements.songId, songId)).orderBy(asc(songArrangements.sort), asc(songArrangements.id));
  const translations = await songTranslations(tx, songId);
  const textOf = new Map(parts.map((p) => [p.id, p.content]));
  return {
    name: s.name,
    author: s.author,
    publisher: s.publisher,
    year: s.year,
    ccli: s.ccli,
    parts: parts.map((p) => ({ id: p.id, labelId: p.labelId, labelText: p.labelText ?? null, labelColor: p.labelColor ?? null, content: p.content })),
    arrangements: arrangements.map((a) => ({ id: a.id, name: a.name, partIds: parsePartIds(a.partIds) })),
    // More than a song may have, from an import, is left out, so that the version always has room (SONG-R66).
    translations: !translationsFit(translations) ? undefined : translations.map((t) => ({ partId: t.partId, lang: t.lang, content: t.content, sourceText: t.sourceText === textOf.get(t.partId) ? null : t.sourceText })),
  };
}

/**
 * Keeps the song as it is now, before a change to it: on the server only (`ctx.now`). None is kept of a
 * song with no parts, nor when the newest version is the same song, or, unless `always`, when the same person made it under
 * SONG_VERSION_WINDOW_MS ago; with `anyones`, whoever made it. A restore and an import's replacement always keep one.
 */
export async function keepSongVersion(tx: Tx, songId: string, ctx: MutatorCtx, when: { always?: boolean; anyones?: boolean } = {}) {
  if (ctx.now === undefined) return;
  const snapshot = await snapshotOf(tx, songId);
  // A song with no parts yet is a new one being written: nothing in it to go back to.
  if (!snapshot?.parts.length) return;
  await insertVersion(tx, songId, snapshot, ctx, when);
}

const newestFirst = [desc(songVersions.createdAt), desc(songVersions.id)];

/** The song's newest version. */
const newestVersion = async (tx: Tx, songId: string) => (await tx.select().from(songVersions).where(eq(songVersions.songId, songId)).orderBy(...newestFirst).limit(1))[0];

/** `keepVersion` for a song's. */
async function insertVersion(tx: Tx, songId: string, snapshot: SongSnapshot, ctx: MutatorCtx, when: { always?: boolean; anyones?: boolean; mark?: string }) {
  const rows: VersionRows = {
    newest: () => newestVersion(tx, songId),
    has: async (versionId) => (await tx.select({ id: songVersions.id }).from(songVersions).where(eq(songVersions.id, versionId))).length > 0,
    ids: async () => (await tx.select({ id: songVersions.id }).from(songVersions).where(eq(songVersions.songId, songId)).orderBy(...newestFirst)).map((v) => v.id),
    insert: async (v) => void (await tx.insert(songVersions).values({ ...v, songId, name: snapshot.name })),
    remove: async (versionId) => void (await tx.delete(songVersions).where(eq(songVersions.id, versionId))),
  };
  await keepVersion(rows, songId, JSON.stringify(snapshot), ctx, { limit: SONG_VERSION_LIMIT, windowMs: SONG_VERSION_WINDOW_MS, ...when });
}

/** The end of the id of a version that holds texts whose parts were gone: the next such text may go in it too. */
const GONE_MARK = ':gone';

/**
 * Keeps a text written for a part that is gone (SONG-R24) as a version of its song: the song as it is, with the part
 * where its writer saw it. What the same person wrote so within the window goes in one version, each part with its last
 * text: a field saves as it is typed in, and a device that was offline sends every step.
 */
export async function keepGoneText(tx: Tx, part: { id: string; content: string }, seen: SeenPart, ctx: MutatorCtx) {
  if (ctx.now === undefined) return;
  const newest = await newestVersion(tx, seen.songId);
  const open = newest?.id.endsWith(GONE_MARK) && newest.userId === ctx.userId && ctx.now - newest.createdAt < SONG_VERSION_WINDOW_MS ? newest : undefined;
  const snapshot = open ? parseSongSnapshot(open.data) : await snapshotOf(tx, seen.songId);
  if (!snapshot) return;
  const there = snapshot.parts.find((p) => p.id === part.id);
  if (there) there.content = part.content;
  else {
    const label = seen.labelText ? await labelWith(tx, seen.labelText) : undefined;
    snapshot.parts.splice(seen.index, 0, { id: part.id, labelId: label?.id ?? null, labelText: label?.text ?? seen.labelText, labelColor: label?.color ?? null, content: part.content });
  }
  if (open) await tx.update(songVersions).set({ data: JSON.stringify(snapshot) }).where(eq(songVersions.id, open.id));
  else await insertVersion(tx, seen.songId, snapshot, ctx, { always: true, mark: GONE_MARK });
}

/** `keepSongVersion` for a change that names a part. */
export async function keepVersionOfPart(tx: Tx, partId: string, ctx: MutatorCtx) {
  if (ctx.now === undefined) return;
  const [p] = await tx.select({ songId: songParts.songId }).from(songParts).where(eq(songParts.id, partId));
  if (p) await keepSongVersion(tx, p.songId, ctx);
}

/** `keepSongVersion` for a change that names an arrangement. */
export async function keepVersionOfArrangement(tx: Tx, arrangementId: string, ctx: MutatorCtx) {
  if (ctx.now === undefined) return;
  const [a] = await tx.select({ songId: songArrangements.songId }).from(songArrangements).where(eq(songArrangements.id, arrangementId));
  if (a) await keepSongVersion(tx, a.songId, ctx);
}

/** A part's label on restore: the label it had if that is still there (renamed or not), else one with its text. */
async function labelFor(tx: Tx, part: SongSnapshot['parts'][number]): Promise<string | null> {
  if (part.labelId) {
    const [l] = await tx.select({ id: labels.id }).from(labels).where(eq(labels.id, part.labelId));
    if (l) return l.id;
  }
  return ensureLabel(tx, part.labelText);
}

export const restoreSongVersionArgs = z.object({ songId: id, versionId: z.string().min(1).max(200) });
/**
 * "Återställ version" (SONG-R22 as decided in D9): keeps the song as it is now, then gives it the version's
 * fields, parts (with their ids, so presentations and arrangements find them) and arrangements. Parts and
 * arrangements the version does not have are deleted; items that chose such an arrangement fall back to all
 * parts (SONG-R18). The translations are the version's; one kept before versions had them says nothing of them, so the
 * parts that stay keep theirs (SONG-R63).
 */
export async function restoreSongVersion(tx: Tx, a: z.output<typeof restoreSongVersionArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [v] = await tx
    .select({ data: songVersions.data })
    .from(songVersions)
    .where(and(eq(songVersions.id, a.versionId), eq(songVersions.songId, a.songId)));
  if (!v) throw new MutationError('not-found', 'version not found');
  const [s] = await tx.select({ id: songs.id }).from(songs).where(eq(songs.id, a.songId));
  if (!s) throw new MutationError('not-found', 'song not found');
  await keepSongVersion(tx, a.songId, ctx, { always: true });
  const snap = parseSongSnapshot(v.data);
  await tx.update(songs).set({ name: snap.name, author: snap.author, publisher: snap.publisher, year: snap.year, ccli: snap.ccli }).where(eq(songs.id, a.songId));
  await renameSongItems(tx, a.songId, snap.name);

  const partIds = snap.parts.map((p) => p.id);
  const arrangementIds = snap.arrangements.map((x) => x.id);
  await tx.delete(songArrangements).where(and(eq(songArrangements.songId, a.songId), notInArray(songArrangements.id, arrangementIds)));
  // A version from a zip may take a part from another song: its translations come with it, so none is left to keep it.
  if (partIds.length) await tx.update(songPartTranslations).set({ songId: a.songId }).where(inArray(songPartTranslations.partId, partIds));
  const translated = eq(songPartTranslations.songId, a.songId);
  await tx.delete(songPartTranslations).where(snap.translations ? translated : and(translated, notInArray(songPartTranslations.partId, partIds)));
  await tx.delete(songParts).where(and(eq(songParts.songId, a.songId), notInArray(songParts.id, partIds)));
  for (const [sort, p] of snap.parts.entries()) {
    const labelId = await labelFor(tx, p);
    await tx
      .insert(songParts)
      .values({ id: p.id, songId: a.songId, sort, labelId, content: p.content })
      .onConflictDoUpdate({ target: songParts.id, set: { songId: a.songId, sort, labelId, content: p.content } });
  }
  const own = new Set(partIds);
  const textOf = new Map(snap.parts.map((p) => [p.id, p.content]));
  for (const { partId, ...t } of snap.translations ?? []) {
    // A version may have come with an import, so its translations are checked as any other's.
    const checked = translationSchema.safeParse({ ...t, sourceText: t.sourceText ?? textOf.get(partId) });
    if (!own.has(partId) || !checked.success) continue;
    const row = { songId: a.songId, partId, ...checked.data };
    await tx.insert(songPartTranslations).values({ id: translationId(partId, t.lang), ...row }).onConflictDoUpdate({ target: songPartTranslations.id, set: row });
  }
  for (const [sort, x] of snap.arrangements.entries()) {
    const ids = JSON.stringify(x.partIds.filter((p) => own.has(p)));
    const isNew = await isNewArrangement(tx, x.id);
    await tx
      .insert(songArrangements)
      .values({ id: x.id, songId: a.songId, name: x.name, partIds: ids, sort })
      .onConflictDoUpdate({ target: songArrangements.id, set: { songId: a.songId, name: x.name, partIds: ids, sort } });
    if (isNew) await keepOriginal(tx, a.songId);
  }
}
