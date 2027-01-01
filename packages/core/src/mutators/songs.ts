import { and, asc, count, eq, isNull, max, ne } from 'drizzle-orm';
import { z } from 'zod';
import { songArrangements, songMaterials, songPartTranslations, songParts, songs, songVersions } from '../schema.ts';
import { cutChars } from '../chars.ts';
import type { SeenPart } from '../protocol.ts';
import { keepGoneText, keepSongVersion, keepVersionOfPart } from './history.ts';
import { ensureLabel } from './labels.ts';
import { renameSongItems } from './presentations.ts';
import { parsePartIds } from '../slides.ts';
import { FIELD_RULES } from '../mutation.ts';
import { id, LIMITS, limit, MutationError, name, optionalText, requirePermission, type MutatorCtx, type Tx, isNewArrangement, keepOriginal } from './base.ts';

// ------------------------------------------------------------------ songs

/** `draft`: made in the add dialog, in no list until `publishSong` (Skapa) or gone with `purgeSong` (Avbryt). */
export const createSongArgs = z.object({ id, name, author: optionalText(FIELD_RULES.author.max).optional(), draft: z.boolean().optional() });
export async function createSong(tx: Tx, a: z.output<typeof createSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [n] = await tx.select({ n: count() }).from(songs).where(and(isNull(songs.deletedAt), isNull(songs.draft)));
  limit((n?.n ?? 0) >= LIMITS.songs, 'songs');
  await tx
    .insert(songs)
    .values({ id: a.id, name: a.name, author: a.author ?? null, draft: a.draft ? 1 : null })
    .onConflictDoNothing();
}

export const publishSongArgs = z.object({ id });
/** Skapa in the add dialog: a draft becomes a song of the library, as any other. */
export async function publishSong(tx: Tx, a: z.output<typeof publishSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  await tx.update(songs).set({ draft: null }).where(eq(songs.id, a.id));
}

export const updateSongArgs = z.object({
  id,
  name: name.optional(),
  author: optionalText(FIELD_RULES.author.max).optional(),
  publisher: optionalText(FIELD_RULES.publisher.max).optional(),
  year: z.number().int().min(0).max(9999).nullable().optional(),
  ccli: optionalText(FIELD_RULES.ccli.max).optional(),
});
export async function updateSong(tx: Tx, a: z.output<typeof updateSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const { id: songId, ...fields } = a;
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  if (!Object.keys(set).length) return;
  await keepSongVersion(tx, songId, ctx);
  await tx.update(songs).set(set).where(eq(songs.id, songId));
  if (a.name !== undefined) await renameSongItems(tx, songId, a.name);
}

export const trashSongArgs = z.object({ id, at: z.number().int() });
export async function trashSong(tx: Tx, a: z.output<typeof trashSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  await tx.update(songs).set({ deletedAt: a.at }).where(eq(songs.id, a.id));
}

export const restoreSongArgs = z.object({ id });
export async function restoreSong(tx: Tx, a: z.output<typeof restoreSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  await tx.update(songs).set({ deletedAt: null }).where(eq(songs.id, a.id));
}

/** Deletes a song with its parts, their translations, its arrangements and history. Presentation items that use it stay, and say the song is gone. */
export async function deleteSongRows(tx: Tx, songId: string) {
  await tx.delete(songMaterials).where(eq(songMaterials.songId, songId));
  await tx.delete(songVersions).where(eq(songVersions.songId, songId));
  await tx.delete(songArrangements).where(eq(songArrangements.songId, songId));
  await tx.delete(songPartTranslations).where(eq(songPartTranslations.songId, songId));
  await tx.delete(songParts).where(eq(songParts.songId, songId));
  await tx.delete(songs).where(eq(songs.id, songId));
}

export const purgeSongArgs = z.object({ id });
/** Permanent delete (SONG-R27, D14): only of a song that is in the trash where this runs, or of a draft (Avbryt). */
export async function purgeSong(tx: Tx, a: z.output<typeof purgeSongArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [s] = await tx.select({ deletedAt: songs.deletedAt, draft: songs.draft }).from(songs).where(eq(songs.id, a.id));
  if (!s) return; // already gone: nothing to do
  if (s.deletedAt === null && s.draft === null) throw new MutationError('not-in-trash', 'song is not in the trash');
  await deleteSongRows(tx, a.id);
}

export async function partIdsInOrder(tx: Tx, songId: string): Promise<string[]> {
  const rows = await tx
    .select({ id: songParts.id })
    .from(songParts)
    .where(eq(songParts.songId, songId))
    .orderBy(asc(songParts.sort), asc(songParts.id));
  return rows.map((r) => r.id);
}

/** Writes 0..n-1 as the sort of the given part ids, touching only rows that change. */
async function renumberParts(tx: Tx, order: string[]) {
  for (const [i, partId] of order.entries()) {
    await tx
      .update(songParts)
      .set({ sort: i })
      .where(and(eq(songParts.id, partId), ne(songParts.sort, i)));
  }
}

const partContent = z.string().max(FIELD_RULES.partContent.max);
const labelText = z.string().trim().max(FIELD_RULES.label.max).nullable();

export const addSongPartArgs = z.object({ id, songId: id, labelText, content: partContent });
/** Appends a part to a song. */
export async function addSongPart(tx: Tx, a: z.output<typeof addSongPartArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [s] = await tx.select({ id: songs.id }).from(songs).where(eq(songs.id, a.songId));
  if (!s) throw new MutationError('not-found', 'song not found');
  const [n] = await tx.select({ n: count() }).from(songParts).where(eq(songParts.songId, a.songId));
  limit((n?.n ?? 0) >= LIMITS.partsPerSong, 'parts');
  await keepSongVersion(tx, a.songId, ctx);
  const [top] = await tx.select({ last: max(songParts.sort) }).from(songParts).where(eq(songParts.songId, a.songId));
  await tx
    .insert(songParts)
    .values({
      id: a.id,
      songId: a.songId,
      sort: (top?.last ?? -1) + 1,
      labelId: await ensureLabel(tx, a.labelText),
      content: a.content,
    })
    .onConflictDoNothing();
}

/** A name as its writer saw it, shortened and not refused: an import may have brought a longer one, and the text that comes with it is to be kept. */
const seenName = (maxLength: number) => z.string().transform((s) => cutChars(s.trim(), maxLength));

export const updateSongPartArgs = z.object({
  id,
  content: partContent.optional(),
  labelText: labelText.optional(),
  seen: z.object({ songId: id, songName: seenName(FIELD_RULES.name.max), labelText: seenName(FIELD_RULES.label.max).nullable(), index: z.number().int().min(0) }).optional(),
});
/** Refuses a text whose part is gone: `part-gone` where it is kept in the song's history, `not-found` where the song is gone too. */
async function refuseIfGone(tx: Tx, part: { id: string; content: string }, seen: SeenPart, ctx: MutatorCtx & { now: number }) {
  const [there] = await tx.select({ id: songParts.id }).from(songParts).where(eq(songParts.id, part.id));
  if (there) return;
  const [song] = await tx.select({ id: songs.id }).from(songs).where(eq(songs.id, seen.songId));
  if (!song) throw new MutationError('not-found', 'the song is gone');
  throw new MutationError('part-gone', 'the part is gone', () => keepGoneText(tx, part, seen, ctx));
}

/**
 * A part's text, its label, or both. `seen` is the part as the writer of the text saw it: where the part is gone, the
 * server then refuses the text, so that they are told, and keeps it in the song's history (SONG-R24). A device lets it
 * through to the server, which alone keeps versions. Without `seen`, from an older app, nothing is done.
 */
export async function updateSongPart(tx: Tx, a: z.output<typeof updateSongPartArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const { content, seen } = a;
  // A blank text is nothing to lose.
  if (ctx.now !== undefined && seen && content?.trim()) await refuseIfGone(tx, { id: a.id, content }, seen, { ...ctx, now: ctx.now });
  const set: { content?: string; labelId?: string | null } = {};
  if (a.content !== undefined) set.content = a.content;
  if (a.labelText !== undefined) set.labelId = await ensureLabel(tx, a.labelText);
  if (!Object.keys(set).length) return;
  await keepVersionOfPart(tx, a.id, ctx);
  await tx.update(songParts).set(set).where(eq(songParts.id, a.id));
}

export const removeSongPartArgs = z.object({ id });
/**
 * Deletes exactly the named part and its translations, closes the gap, and takes every occurrence
 * of it out of the song's arrangements (SONG-R14; all of them, 02 Q7). A
 * no-op if it is already gone. With translations, a version is always kept first: they may be others' work, newer than
 * the newest version (SONG-R67).
 */
export async function removeSongPart(tx: Tx, a: z.output<typeof removeSongPartArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [p] = await tx.select({ songId: songParts.songId }).from(songParts).where(eq(songParts.id, a.id));
  if (!p) return;
  const [translated] = await tx.select({ id: songPartTranslations.id }).from(songPartTranslations).where(eq(songPartTranslations.partId, a.id)).limit(1);
  await keepSongVersion(tx, p.songId, ctx, { always: !!translated });
  await tx.delete(songPartTranslations).where(eq(songPartTranslations.partId, a.id));
  await tx.delete(songParts).where(eq(songParts.id, a.id));
  await renumberParts(tx, await partIdsInOrder(tx, p.songId));
  const arrangements = await tx
    .select({ id: songArrangements.id, partIds: songArrangements.partIds })
    .from(songArrangements)
    .where(eq(songArrangements.songId, p.songId));
  for (const arr of arrangements) {
    const ids = parsePartIds(arr.partIds);
    if (ids.includes(a.id)) {
      await tx
        .update(songArrangements)
        .set({ partIds: JSON.stringify(ids.filter((x) => x !== a.id)) })
        .where(eq(songArrangements.id, arr.id));
    }
  }
}

export const moveSongPartArgs = z.object({ id, toIndex: z.number().int().min(0) });
/** Moves a part to an index among the song's parts as they are where this runs. */
export async function moveSongPart(tx: Tx, a: z.output<typeof moveSongPartArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [p] = await tx.select({ songId: songParts.songId }).from(songParts).where(eq(songParts.id, a.id));
  if (!p) return;
  await keepSongVersion(tx, p.songId, ctx);
  const order = (await partIdsInOrder(tx, p.songId)).filter((x) => x !== a.id);
  order.splice(Math.min(a.toIndex, order.length), 0, a.id);
  await renumberParts(tx, order);
}

// ------------------------------------------------------------------ import

const importedSong = z.object({
  id,
  name,
  author: optionalText(FIELD_RULES.author.max),
  publisher: optionalText(FIELD_RULES.publisher.max),
  ccli: optionalText(FIELD_RULES.ccli.max),
  parts: z.array(z.object({ id, labelText, content: partContent })).min(1).max(LIMITS.partsPerSong),
  arrangements: z
    .array(z.object({ id, name: optionalText(FIELD_RULES.arrangementName.max), partIds: z.array(id).max(500) }))
    .max(LIMITS.arrangementsPerSong),
  /** The library song this one replaces, as the importer chose; null adds it, whatever its name. */
  replaces: id.nullable(),
});

export const importSongsArgs = z.object({ songs: z.array(importedSong).min(1).max(500) });
/**
 * Songs read from ProPresenter files (spec 02 "Import", SONG-R42–R44 as changed on 2026-10-31), in one
 * mutation so the import is all or nothing. The importer chose per song: those to skip are not sent, and
 * one that `replaces` a song keeps that song's id and name and takes the file's author, publisher, CCLI
 * number (and no year), parts and arrangements in place of its own. A song to replace that is gone or in
 * the trash where this runs is added instead, so no text is lost; every other song is added, even beside
 * one of the same name.
 */
export async function importSongs(tx: Tx, a: z.output<typeof importSongsArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const library = new Set((await tx.select({ id: songs.id }).from(songs).where(isNull(songs.deletedAt))).map((s) => s.id));
  let live = library.size;
  for (const s of a.songs) {
    let songId = s.replaces && library.has(s.replaces) ? s.replaces : null;
    if (songId) {
      await keepSongVersion(tx, songId, ctx, { always: true }); // D9: the replaced song can be restored
      await tx.update(songs).set({ author: s.author, publisher: s.publisher, year: null, ccli: s.ccli }).where(eq(songs.id, songId));
      await tx.delete(songArrangements).where(eq(songArrangements.songId, songId));
      await tx.delete(songPartTranslations).where(eq(songPartTranslations.songId, songId)); // the file has none; the version kept has them
      await tx.delete(songParts).where(eq(songParts.songId, songId));
    } else {
      limit(live >= LIMITS.songs, 'songs');
      songId = s.id;
      await tx.insert(songs).values({ id: songId, name: s.name, author: s.author, publisher: s.publisher, ccli: s.ccli }).onConflictDoNothing();
      library.add(songId);
      live++;
    }
    for (const [sort, p] of s.parts.entries()) {
      await tx
        .insert(songParts)
        .values({ id: p.id, songId, sort, labelId: await ensureLabel(tx, p.labelText), content: p.content })
        .onConflictDoNothing();
    }
    const own = new Set(s.parts.map((p) => p.id));
    for (const [sort, arr] of s.arrangements.entries()) {
      const isNew = await isNewArrangement(tx, arr.id);
      await tx
        .insert(songArrangements)
        .values({ id: arr.id, songId, name: arr.name, partIds: JSON.stringify(arr.partIds.filter((x) => own.has(x))), sort })
        .onConflictDoNothing();
      if (isNew) await keepOriginal(tx, songId);
    }
  }
}
