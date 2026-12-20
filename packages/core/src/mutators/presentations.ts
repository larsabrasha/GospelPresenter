import { and, asc, count, eq, gt, gte, max, ne, sql } from 'drizzle-orm';
import { FIELD_RULES, MAX_VERSES_PER_ITEM } from '../mutation.ts';
import { z } from 'zod';
import { BIBLE_ITEM_LIMITS, BIBLE_LIMITS, bibleItemTitle, splitBibleSlides, type BibleItemContent } from '../bible.ts';
import { overlays, presentationItems, presentations, presentationVersions, songArrangements, songs } from '../schema.ts';
import { ORIGINAL_ARRANGEMENT } from '../slides.ts';
import { eventFollowsPresentation, titleFollowsName } from './event-link.ts';
import { keepPresentationVersion } from './presentation-versions.ts';
import { requireTheme } from './themes.ts';
import { id, LIMITS, limit, MutationError, name, optionalText, requirePermission, type MutatorCtx, type Tx } from './base.ts';

// ------------------------------------------------------------------ presentations

/** A time of day, `HH:MM`. */
export const eventTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable();
export const eventLocation = optionalText(FIELD_RULES.location.max);
export const eventDescription = optionalText(FIELD_RULES.description.max);

/** When and where, and what it is about: the details dialog's fields (spec 03 2a). */
const eventFields = {
  eventDate: z.iso.date().nullable().optional(),
  time: eventTime.optional(),
  location: eventLocation.optional(),
  description: eventDescription.optional(),
};

export const createPresentationArgs = z.object({ id, name, ...eventFields });
export async function createPresentation(tx: Tx, a: z.output<typeof createPresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await tx
    .insert(presentations)
    .values({
      id: a.id,
      name: a.name,
      eventDate: a.eventDate ?? null,
      time: a.time ?? null,
      location: a.location ?? null,
      description: a.description ?? null,
      updatedAt: changedAt(ctx),
    })
    .onConflictDoNothing();
  // With a date it is a presentation of an event, made with it (docs/planning.md, "One date").
  if (a.eventDate) await eventFollowsPresentation(tx, a.id, changedAt(ctx), ctx);
}

export const renamePresentationArgs = z.object({ id, name });
/** Renames a presentation; a template is renamed with `updateTemplate`. */
export async function renamePresentation(tx: Tx, a: z.output<typeof renamePresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await keepPresentationVersion(tx, a.id, ctx);
  await tx
    .update(presentations)
    .set({ name: a.name, updatedAt: changedAt(ctx) })
    .where(and(eq(presentations.id, a.id), eq(presentations.isTemplate, false)));
  await titleFollowsName(tx, a.id, changedAt(ctx), ctx);
}

export const updatePresentationArgs = z.object({
  id,
  name: name.optional(),
  ...eventFields,
  /** The presentation's own theme; null follows the organisation's default (THEME-A5). */
  themeId: id.nullable().optional(),
});
/** The details dialog (spec 03, "Redigera detaljer"): sets the fields it names; a null clears one. */
export async function updatePresentation(tx: Tx, a: z.output<typeof updatePresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  if (a.themeId !== undefined) {
    requirePermission(ctx, 'ViewThemes'); // PRES-R6
    if (a.themeId !== null) await requireTheme(tx, a.themeId);
  }
  const { id: presentationId, ...fields } = a;
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length) {
    await keepPresentationVersion(tx, presentationId, ctx);
    await tx
      .update(presentations)
      .set({ ...set, updatedAt: changedAt(ctx) })
      .where(and(eq(presentations.id, presentationId), eq(presentations.isTemplate, false)));
  }
  // Its date, time and place are its event's: written there too, the event made or let go (docs/planning.md).
  if (['eventDate', 'time', 'location'].some((k) => k in set)) await eventFollowsPresentation(tx, presentationId, changedAt(ctx), ctx);
  if ('name' in set) await titleFollowsName(tx, presentationId, changedAt(ctx), ctx);
}

/**
 * The arrangement if it is one of the song's, or Original (its parts in their own order, SONG-R58), else null: the item
 * then shows the song's default, its first arrangement.
 */
export async function ownArrangement(tx: Tx, songId: string, arrangementId: string | null | undefined): Promise<string | null> {
  if (!arrangementId) return null;
  if (arrangementId === ORIGINAL_ARRANGEMENT) return ORIGINAL_ARRANGEMENT;
  const [arr] = await tx
    .select({ id: songArrangements.id })
    .from(songArrangements)
    .where(and(eq(songArrangements.id, arrangementId), eq(songArrangements.songId, songId)));
  return arr ? arr.id : null;
}

/**
 * Inserts an item right after `afterItemId` (spec 03 2d), or last when that
 * is absent or gone, moving the items after it down by one; `beforeItemId`,
 * when it is still there, puts it right before that one instead. False if the
 * item already exists: a replay of an add that already landed.
 */
export async function insertItem(
  tx: Tx,
  afterItemId: string | null | undefined,
  item: Omit<typeof presentationItems.$inferInsert, 'sort'>,
  beforeItemId?: string | null,
): Promise<boolean> {
  const [existing] = await tx.select({ id: presentationItems.id }).from(presentationItems).where(eq(presentationItems.id, item.id));
  if (existing) return false;
  const [n] = await tx
    .select({ n: count(), last: max(presentationItems.sort) })
    .from(presentationItems)
    .where(eq(presentationItems.presentationId, item.presentationId));
  limit((n?.n ?? 0) >= LIMITS.itemsPerPresentation, 'items');
  let sort = (n?.last ?? -1) + 1;
  const [before] = beforeItemId
    ? await tx
        .select({ sort: presentationItems.sort })
        .from(presentationItems)
        .where(and(eq(presentationItems.id, beforeItemId), eq(presentationItems.presentationId, item.presentationId)))
    : [];
  if (before) {
    sort = before.sort;
    await tx
      .update(presentationItems)
      .set({ sort: sql`${presentationItems.sort} + 1` })
      .where(and(eq(presentationItems.presentationId, item.presentationId), gte(presentationItems.sort, before.sort)));
  } else if (afterItemId) {
    const [after] = await tx
      .select({ sort: presentationItems.sort })
      .from(presentationItems)
      .where(and(eq(presentationItems.id, afterItemId), eq(presentationItems.presentationId, item.presentationId)));
    if (after) {
      sort = after.sort + 1;
      await tx
        .update(presentationItems)
        .set({ sort: sql`${presentationItems.sort} + 1` })
        .where(and(eq(presentationItems.presentationId, item.presentationId), gt(presentationItems.sort, after.sort)));
    }
  }
  await tx.insert(presentationItems).values({ ...item, sort });
  return true;
}

/** Now, for `updatedAt`: the server's clock when it runs a push, else this device's. */
export function changedAt(ctx: MutatorCtx): number {
  return ctx.now ?? Date.now();
}

/**
 * The presentation whose running order is about to change, or a template,
 * which only those who manage templates may edit (D24, spec 03 Q3); marks it
 * changed now.
 */
export async function changePresentation(tx: Tx, presentationId: string, ctx: MutatorCtx) {
  const [p] = await tx.select({ isTemplate: presentations.isTemplate }).from(presentations).where(eq(presentations.id, presentationId));
  if (!p) throw new MutationError('not-found', 'presentation not found');
  if (p.isTemplate) requirePermission(ctx, 'ManageTemplates');
  await keepPresentationVersion(tx, presentationId, ctx);
  await tx.update(presentations).set({ updatedAt: changedAt(ctx) }).where(eq(presentations.id, presentationId));
}

/** The same for an item, by its id: false when the item is gone. */
async function requireItem(tx: Tx, itemId: string, ctx: MutatorCtx): Promise<boolean> {
  const [item] = await tx.select({ presentationId: presentationItems.presentationId }).from(presentationItems).where(eq(presentationItems.id, itemId));
  if (!item) return false;
  await changePresentation(tx, item.presentationId, ctx);
  return true;
}

export const addSongToPresentationArgs = z.object({
  itemId: id,
  presentationId: id,
  songId: id,
  arrangementId: id.nullable().optional(),
  /** Insert right after this item (spec 03 2d); appended when absent or gone. */
  afterItemId: id.nullable().optional(),
});
/**
 * Adds a song item. The title is the song's name at add time (spec 03). An
 * arrangement that is no longer the song's is dropped rather than refusing
 * the add, so the item survives a concurrent arrangement delete.
 */
export async function addSongToPresentation(tx: Tx, a: z.output<typeof addSongToPresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await changePresentation(tx, a.presentationId, ctx);
  const [s] = await tx.select({ name: songs.name }).from(songs).where(eq(songs.id, a.songId));
  if (!s) throw new MutationError('not-found', 'song not found');
  await insertItem(tx, a.afterItemId, {
    id: a.itemId,
    presentationId: a.presentationId,
    type: 'song',
    title: s.name,
    sourceId: a.songId,
    arrangementId: await ownArrangement(tx, a.songId, a.arrangementId),
    content: null,
  });
}

/** A renamed song's items, in presentations and templates, take its new name, a title of their own too (PRES-R36). */
export async function renameSongItems(tx: Tx, songId: string, songName: string) {
  await tx
    .update(presentationItems)
    .set({ title: songName })
    .where(and(eq(presentationItems.type, 'song'), eq(presentationItems.sourceId, songId), ne(presentationItems.title, songName)));
}

/** The add-item tab adds at most this many verses (BIBLE-R14, D13). */

const verseArg = z.object({
  b: z.string().regex(/^[0-9A-Z]{3}$/),
  c: z.number().int().min(0).max(999),
  v: z.number().int().min(0).max(999),
  t: z.string().max(BIBLE_LIMITS.verseLength),
});

export const addBibleToPresentationArgs = z.object({
  itemId: id,
  presentationId: id,
  /** The translation the verses came from, and its abbreviation as it was: the item keeps it (D12). */
  bibleId: id,
  translation: z.string().trim().min(1).max(BIBLE_ITEM_LIMITS.translation),
  verses: z.array(verseArg).min(1).max(MAX_VERSES_PER_ITEM),
  afterItemId: id.nullable().optional(),
  /** The title's book names, in the language of the app of the person adding (BIBLE-R13); Swedish when left out. */
  bookNames: z.enum(['sv', 'en']).optional(),
});
/**
 * Adds a Bible passage. It is split into slides here, once, and frozen
 * (BIBLE-R12): re-importing or deleting the translation leaves it as it is
 * (BIBLE-A3, A7). Stored as data, never HTML (D25). The title is the
 * reference with full book names, Swedish or English as `bookNames` says (BIBLE-R13).
 */
export async function addBibleToPresentation(tx: Tx, a: z.output<typeof addBibleToPresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  requirePermission(ctx, 'ViewBibles');
  await changePresentation(tx, a.presentationId, ctx);
  const content: BibleItemContent = { translation: a.translation, slides: splitBibleSlides(a.verses) };
  await insertItem(tx, a.afterItemId, {
    id: a.itemId,
    presentationId: a.presentationId,
    type: 'bible',
    title: bibleItemTitle(a.verses, a.bookNames),
    sourceId: a.bibleId,
    arrangementId: null,
    content: JSON.stringify(content),
  });
}

export const addHeaderToPresentationArgs = z.object({
  itemId: id,
  presentationId: id,
  title: name,
  afterItemId: id.nullable().optional(),
  /** Right before this item instead ("Ny rubrik ovanför"): a section starts at it. */
  beforeItemId: id.nullable().optional(),
});
/**
 * Adds a heading to the running order (spec 03 2f): a name that groups the items after it until the next one, or a
 * point of the programme that is only a name ("Kollekt"). It has no slides, so presenting steps over it.
 */
export async function addHeaderToPresentation(tx: Tx, a: z.output<typeof addHeaderToPresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await changePresentation(tx, a.presentationId, ctx);
  await insertItem(
    tx,
    a.afterItemId,
    { id: a.itemId, presentationId: a.presentationId, type: 'header', title: a.title, sourceId: a.itemId, arrangementId: null, content: null },
    a.beforeItemId,
  );
}

export const renameItemArgs = z.object({ itemId: id, title: name });
/** Renames an item; the song keeps its name (PRES-R36). */
export async function renameItem(tx: Tx, a: z.output<typeof renameItemArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  if (!(await requireItem(tx, a.itemId, ctx))) return;
  await tx.update(presentationItems).set({ title: a.title }).where(eq(presentationItems.id, a.itemId));
}

export const setItemNoteArgs = z.object({ itemId: id, note: optionalText(FIELD_RULES.itemNote.max) });
/** An item's comment, for those who run it (spec 03 2f); blank removes it. Never shown on a screen. */
export async function setItemNote(tx: Tx, a: z.output<typeof setItemNoteArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  if (!(await requireItem(tx, a.itemId, ctx))) return;
  await tx.update(presentationItems).set({ note: a.note }).where(eq(presentationItems.id, a.itemId));
}

export const setItemArrangementArgs = z.object({ itemId: id, arrangementId: id.nullable() });
/** Chooses the arrangement a song item shows (03 Q13); null is the song's default. */
export async function setItemArrangement(tx: Tx, a: z.output<typeof setItemArrangementArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  const [item] = await tx
    .select({ songId: presentationItems.sourceId, type: presentationItems.type })
    .from(presentationItems)
    .where(eq(presentationItems.id, a.itemId));
  if (!item) return; // removed meanwhile
  await requireItem(tx, a.itemId, ctx);
  if (item.type !== 'song') throw new MutationError('not-a-song', 'only a song item has an arrangement');
  const arrangementId = await ownArrangement(tx, item.songId, a.arrangementId);
  if (a.arrangementId !== null && arrangementId === null) throw new MutationError('not-found', 'arrangement not found');
  await tx.update(presentationItems).set({ arrangementId }).where(eq(presentationItems.id, a.itemId));
}

export const setItemOverlayArgs = z.object({ itemId: id, overlayId: id.nullable() });
/**
 * Chooses the overlay an item carries (TODO.md "Overlays"): it switches on
 * when the item goes live and off when it leaves. Null for none.
 */
export async function setItemOverlay(tx: Tx, a: z.output<typeof setItemOverlayArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  requirePermission(ctx, 'ViewOverlays');
  if (!(await requireItem(tx, a.itemId, ctx))) return;
  if (a.overlayId !== null) {
    const [o] = await tx.select({ id: overlays.id }).from(overlays).where(eq(overlays.id, a.overlayId));
    if (!o) throw new MutationError('not-found', 'overlay not found');
  }
  await tx.update(presentationItems).set({ overlayId: a.overlayId }).where(eq(presentationItems.id, a.itemId));
}

export const reorderItemsArgs = z.object({ presentationId: id, itemIds: z.array(id).max(1000) });
/** Puts the named items first, in the given order; other items keep their order after them. */
export async function reorderItems(tx: Tx, a: z.output<typeof reorderItemsArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await changePresentation(tx, a.presentationId, ctx);
  const current = await tx
    .select({ id: presentationItems.id })
    .from(presentationItems)
    .where(eq(presentationItems.presentationId, a.presentationId))
    .orderBy(asc(presentationItems.sort), asc(presentationItems.id));
  const existing = new Set(current.map((r) => r.id));
  const named = a.itemIds.filter((x) => existing.has(x));
  const rest = current.map((r) => r.id).filter((x) => !named.includes(x));
  for (const [i, itemId] of [...named, ...rest].entries()) {
    await tx
      .update(presentationItems)
      .set({ sort: i })
      .where(and(eq(presentationItems.id, itemId), ne(presentationItems.sort, i)));
  }
}

export const moveItemArgs = z.object({ itemId: id, by: z.number().int().min(-1000).max(1000) });
/** Moves an item `by` places in the order as it is where this runs (↑ is -1), stopping at the ends. */
export async function moveItem(tx: Tx, a: z.output<typeof moveItemArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  const [item] = await tx.select({ presentationId: presentationItems.presentationId }).from(presentationItems).where(eq(presentationItems.id, a.itemId));
  if (!item) return;
  await changePresentation(tx, item.presentationId, ctx);
  const order = (
    await tx
      .select({ id: presentationItems.id })
      .from(presentationItems)
      .where(eq(presentationItems.presentationId, item.presentationId))
      .orderBy(asc(presentationItems.sort), asc(presentationItems.id))
  ).map((r) => r.id);
  const at = order.indexOf(a.itemId);
  const to = Math.max(0, Math.min(order.length - 1, at + a.by));
  const next = order.toSpliced(at, 1).toSpliced(to, 0, a.itemId);
  for (const [i, itemId] of next.entries()) {
    await tx
      .update(presentationItems)
      .set({ sort: i })
      .where(and(eq(presentationItems.id, itemId), ne(presentationItems.sort, i)));
  }
}

export const removeItemArgs = z.object({ itemId: id });
/** Deletes exactly the named item; a no-op if it is already gone. */
export async function removeItem(tx: Tx, a: z.output<typeof removeItemArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  if (!(await requireItem(tx, a.itemId, ctx))) return;
  await tx.delete(presentationItems).where(eq(presentationItems.id, a.itemId));
}

// The trash of presentations and that of templates are two (PRES-R24): each
// mutator touches only its own kind, so a presentation's delete never trashes
// a template, and the other way round.

export const trashPresentationArgs = z.object({ id, at: z.number().int() });
export async function trashPresentation(tx: Tx, a: z.output<typeof trashPresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await setDeletedAt(tx, a.id, false, a.at);
}

export const restorePresentationArgs = z.object({ id });
export async function restorePresentation(tx: Tx, a: z.output<typeof restorePresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await setDeletedAt(tx, a.id, false, null);
}

export const purgePresentationArgs = z.object({ id });
/** Permanent delete (D14): only of a presentation that is in the trash where this runs. */
export async function purgePresentation(tx: Tx, a: z.output<typeof purgePresentationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  await purgeRows(tx, a.id, false);
}

export async function setDeletedAt(tx: Tx, presentationId: string, isTemplate: boolean, deletedAt: number | null) {
  await tx
    .update(presentations)
    .set({ deletedAt })
    .where(and(eq(presentations.id, presentationId), eq(presentations.isTemplate, isTemplate)));
}

/** Deletes a trashed presentation or template and its items; its slide decks' pages go with the next clean-up. */
export async function purgeRows(tx: Tx, presentationId: string, isTemplate: boolean) {
  const [p] = await tx
    .select({ deletedAt: presentations.deletedAt })
    .from(presentations)
    .where(and(eq(presentations.id, presentationId), eq(presentations.isTemplate, isTemplate)));
  if (!p) return; // already gone (or of the other kind): nothing to do
  if (p.deletedAt === null) throw new MutationError('not-in-trash', `${isTemplate ? 'template' : 'presentation'} is not in the trash`);
  await tx.delete(presentationVersions).where(eq(presentationVersions.presentationId, presentationId));
  await tx.delete(presentationItems).where(eq(presentationItems.presentationId, presentationId));
  await tx.delete(presentations).where(eq(presentations.id, presentationId));
}
