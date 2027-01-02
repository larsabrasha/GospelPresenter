import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { CUSTOM_LIMITS, parseCustomPage, parseCustomPages, type CustomPage } from '../custom-slides.ts';
import { MutationError } from '../mutation.ts';
import { customSlides, overlays, textTranslations } from '../schema.ts';
import { languageSchema, TEXT_OWNERS, TEXT_TRANSLATION_MAX, textTranslationId, TRANSLATIONS_MAX_BYTES, translationsFit, translationState, type TextOwner } from '../translations.ts';
import { id, requirePermission, type MutatorCtx, type Tx } from './base.ts';

// ------------------------------------------------------------------ the translations of slideshows' and overlays' texts

// docs/custom-slides.md, "Translations". As a song's (translations.ts), with one difference: a slideshow and an overlay
// have no history to keep a text in, so one that somebody else wrote is not written over unseen (`replaces`).

const elementId = z.string().min(1).max(40);

const may = (ctx: MutatorCtx, kind: TextOwner) => requirePermission(ctx, kind === 'slide' ? 'ManagePresentations' : 'ManageOverlays');

/** The pages of a slideshow, or an overlay's one; none where it is gone. */
async function pagesOf(tx: Tx, kind: TextOwner, ownerId: string): Promise<CustomPage[]> {
  if (kind === 'slide') {
    const [s] = await tx.select({ pages: customSlides.pages }).from(customSlides).where(eq(customSlides.id, ownerId));
    return s ? parseCustomPages(s.pages) : [];
  }
  const [o] = await tx.select({ content: overlays.content }).from(overlays).where(eq(overlays.id, ownerId));
  return o ? [parseCustomPage(o.content)] : [];
}

/** Every text on `pages`, by its element's id. */
const textsOf = (pages: readonly CustomPage[]) => new Map(pages.flatMap((p) => p.elements.flatMap((e): [string, string][] => (e.kind === 'text' ? [[e.id, e.text]] : []))));

/** The owner's rows: by its kind too, so a change of an overlay by a slideshow's id reaches none of the slideshow's. */
const ownedBy = (kind: TextOwner, ownerId: string) => and(eq(textTranslations.ownerKind, kind), eq(textTranslations.ownerId, ownerId));

const rowsOf = (tx: Tx, kind: TextOwner, ownerId: string) => tx.select().from(textTranslations).where(ownedBy(kind, ownerId)).orderBy(textTranslations.id);
type Row = Awaited<ReturnType<typeof rowsOf>>[number];

const fit = (rows: readonly Row[]) => translationsFit(rows.map((r) => ({ partId: r.elementId, lang: r.lang, content: r.content, sourceText: r.sourceText })));

/**
 * Whether the owner has room for `more` translations beside those it has (TRANSLATIONS_MAX_BYTES). Where it has not, those
 * kept for a text no longer on its pages go first.
 */
async function hasRoom(tx: Tx, kind: TextOwner, ownerId: string, texts: ReadonlyMap<string, string>, more: readonly Row[] = []) {
  const rows = await rowsOf(tx, kind, ownerId);
  if (fit([...rows, ...more])) return true;
  for (const gone of new Set(rows.map((r) => r.elementId).filter((e) => !texts.has(e)))) {
    await tx.delete(textTranslations).where(and(ownedBy(kind, ownerId), eq(textTranslations.elementId, gone)));
  }
  return fit([...rows.filter((r) => texts.has(r.elementId)), ...more]);
}

async function requireRoom(tx: Tx, kind: TextOwner, ownerId: string, texts: ReadonlyMap<string, string>) {
  if (!(await hasRoom(tx, kind, ownerId, texts))) throw new MutationError('limit', 'there is as much translated text here as there may be');
}

const translation = z.object({
  kind: z.enum(TEXT_OWNERS),
  ownerId: id,
  elementId,
  lang: languageSchema,
  content: z.string().max(TEXT_TRANSLATION_MAX),
  /** The original as the writer saw it, never what the page has where this runs (SONG-R61). */
  sourceText: z.string().max(CUSTOM_LIMITS.text),
});

export const setTextTranslationArgs = translation.extend({ replaces: z.string().max(TEXT_TRANSLATION_MAX).optional() });
/**
 * A text in `lang`, as it is typed; a blank one removes it. One there already keeps the original it was made from, so a
 * change of it confirms nothing, but where the writer saw another original than the page has here it is of that one.
 *
 * `replaces` is the translation the writer had before them, blank for none: where the one here is another, somebody else
 * wrote it, and this is refused (`newer-change`) rather than lose it. Without `replaces` it is written over. A text for
 * an element that is gone is refused too, so its writer is told.
 */
export async function setTextTranslation(tx: Tx, a: z.output<typeof setTextTranslationArgs>, ctx: MutatorCtx) {
  may(ctx, a.kind);
  const rowId = textTranslationId(a.ownerId, a.elementId, a.lang);
  const [here] = await tx.select({ kind: textTranslations.ownerKind, content: textTranslations.content }).from(textTranslations).where(eq(textTranslations.id, rowId));
  if (here && here.kind !== a.kind) throw new MutationError('not-found', 'the text belongs to something else');
  if (here && a.replaces !== undefined && here.content !== a.replaces && here.content !== a.content) throw new MutationError('newer-change', 'another translation was written here');
  if (a.content.trim() === '') {
    await tx.delete(textTranslations).where(eq(textTranslations.id, rowId));
    return;
  }
  const texts = textsOf(await pagesOf(tx, a.kind, a.ownerId));
  const original = texts.get(a.elementId);
  if (original === undefined) throw new MutationError('not-found', 'the text is gone');
  const renew = translationState(original, a) === 'review';
  await tx
    .insert(textTranslations)
    .values({ id: rowId, ownerKind: a.kind, ownerId: a.ownerId, elementId: a.elementId, lang: a.lang, content: a.content, sourceText: a.sourceText })
    .onConflictDoUpdate({ target: textTranslations.id, set: { content: a.content, ...(renew ? { sourceText: a.sourceText } : {}) } });
  await requireRoom(tx, a.kind, a.ownerId, texts);
}

export const confirmTextTranslationArgs = translation;
/** "Översättningen stämmer": `content` goes with `sourceText`, both as the person saw them; a translation that is another by now is not confirmed. */
export async function confirmTextTranslation(tx: Tx, a: z.output<typeof confirmTextTranslationArgs>, ctx: MutatorCtx) {
  may(ctx, a.kind);
  await tx
    .update(textTranslations)
    .set({ sourceText: a.sourceText })
    .where(and(eq(textTranslations.id, textTranslationId(a.ownerId, a.elementId, a.lang)), eq(textTranslations.ownerKind, a.kind), eq(textTranslations.content, a.content)));
  await requireRoom(tx, a.kind, a.ownerId, textsOf(await pagesOf(tx, a.kind, a.ownerId)));
}

// ------------------------------------------------------------------ with the pages (custom-slides.ts, overlays.ts)

/**
 * The elements of a save that were made as copies since the last one, in the order they were made: a copy has an id of
 * its own, so only the editor knows what it is of.
 */
export const copiesArgs = z
  .array(z.object({ from: elementId, to: elementId }))
  .max(CUSTOM_LIMITS.pages * CUSTOM_LIMITS.elements)
  .optional();

/**
 * Gives each copy the translations of what it is a copy of, which may be a text already gone (cut, then pasted) or a copy
 * itself; one it has already stays. `pages` are those saved. Without room for them the copies have none: what is on the
 * page matters more.
 */
export async function copyTextTranslations(tx: Tx, kind: TextOwner, ownerId: string, pages: readonly CustomPage[], copies: z.output<typeof copiesArgs>) {
  if (!copies?.length) return;
  const there = new Set<string>();
  const of = new Map<string, Row[]>();
  const add = (r: Row) => {
    there.add(r.id);
    of.set(r.elementId, [...(of.get(r.elementId) ?? []), r]);
  };
  for (const r of await rowsOf(tx, kind, ownerId)) add(r);
  const made: Row[] = [];
  let length = 0;
  for (const { from, to } of copies) {
    for (const r of of.get(from) ?? []) {
      const copy = { ...r, id: textTranslationId(ownerId, to, r.lang), ownerKind: kind, elementId: to };
      if (there.has(copy.id)) continue;
      add(copy);
      made.push(copy);
      length += copy.content.length + copy.sourceText.length;
      if (length > TRANSLATIONS_MAX_BYTES) return; // never room for, so not measured whole
    }
  }
  if (!made.length || !(await hasRoom(tx, kind, ownerId, textsOf(pages), made))) return;
  // A row's id does not say the kind: one that the other kind has by the same owner's id stays.
  for (const row of made) await tx.insert(textTranslations).values(row).onConflictDoNothing();
}

/** With the slideshow or the overlay, deleted for good. */
export const deleteTextTranslations = (tx: Tx, kind: TextOwner, ownerId: string) => tx.delete(textTranslations).where(ownedBy(kind, ownerId));
