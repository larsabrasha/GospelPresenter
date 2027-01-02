import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { BIBLE_LIMITS, importedBibleId } from '../bible.ts';
import { bibleBlobs, bibles, bibleTexts, orgSettings } from '../schema.ts';
import { bibleLanguage, languageSchema, WATCH_BIBLES_SETTING, watchBibles } from '../translations.ts';
import { id, limit, MutationError, name, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { setSetting } from './translations.ts';

// ------------------------------------------------------------------ bibles

/** Drops a stored text that no translation names any more. */
async function dropUnusedText(tx: Tx, hash: string) {
  const [used] = await tx.select({ id: bibles.id }).from(bibles).where(eq(bibles.contentHash, hash));
  if (used) return;
  await tx.delete(bibleBlobs).where(eq(bibleBlobs.hash, hash));
  await tx.delete(bibleTexts).where(eq(bibleTexts.hash, hash));
}

export const importBibleArgs = z.object({
  name,
  abbreviation: z.string().trim().min(1).max(BIBLE_LIMITS.abbreviation),
  language: z.string().trim().max(BIBLE_LIMITS.language).nullable(),
  /** The text, uploaded first (`PUT /bibles/{hash}`) and stored where this runs. */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
});
/**
 * Imports a translation, or replaces the one with the same abbreviation
 * (BIBLE-R5): its id comes from the abbreviation in the file, so the row is kept and its
 * name, text and count change. Its abbreviation and language stay, as an Admin may have set them (BIBLE-R18); a language
 * only the file has is taken. At most 10, counted only for a new one. The
 * text must be stored here already: on the server the upload put it there, on
 * the importing device the import did. The verse count is the text's own.
 */
export async function importBible(tx: Tx, a: z.output<typeof importBibleArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageBibles'); // D24
  const [text] = await tx.select({ verseCount: bibleBlobs.verseCount }).from(bibleBlobs).where(eq(bibleBlobs.hash, a.contentHash));
  if (!text) throw new MutationError('bible-text-missing', 'the text of this translation has not been uploaded');
  const bid = importedBibleId(a);
  const [existing] = await tx.select({ contentHash: bibles.contentHash, abbreviation: bibles.abbreviation, language: bibles.language }).from(bibles).where(eq(bibles.id, bid));
  if (!existing) {
    const [n] = await tx.select({ n: count() }).from(bibles);
    limit((n?.n ?? 0) >= BIBLE_LIMITS.bibles, 'Bibles');
  }
  const row = { name: a.name, abbreviation: existing?.abbreviation ?? a.abbreviation, language: existing?.language ?? a.language, verseCount: text.verseCount, contentHash: a.contentHash };
  if (existing) await tx.update(bibles).set(row).where(eq(bibles.id, bid));
  else await tx.insert(bibles).values({ id: bid, ...row });
  if (existing && existing.contentHash !== a.contentHash) await dropUnusedText(tx, existing.contentHash);
}

export const renameBibleArgs = z.object({ id, name });
/** A translation's name; its abbreviation, and so its id, stay. */
export async function renameBible(tx: Tx, a: z.output<typeof renameBibleArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageBibles');
  await tx.update(bibles).set({ name: a.name }).where(eq(bibles.id, a.id));
}

export const deleteBibleArgs = z.object({ id });
/** Deletes a translation (BIBLE-R7): no trash, and items made from it keep their text; no guest reads in it any more. A no-op if it is gone. */
export async function deleteBible(tx: Tx, a: z.output<typeof deleteBibleArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageBibles'); // D24
  const [b] = await tx.select({ contentHash: bibles.contentHash }).from(bibles).where(eq(bibles.id, a.id));
  if (!b) return;
  await tx.delete(bibles).where(eq(bibles.id, a.id));
  await dropUnusedText(tx, b.contentHash);
  await unchoose(tx, a.id, null);
}

export const setBibleAbbreviationArgs = z.object({ id, abbreviation: importBibleArgs.shape.abbreviation });
/** A translation's abbreviation, as guests and new readings are shown it (BIBLE-R18). Its id stays, so its file imported again is still this one. */
export async function setBibleAbbreviation(tx: Tx, a: z.output<typeof setBibleAbbreviationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageBibles');
  await tx.update(bibles).set({ abbreviation: a.abbreviation }).where(eq(bibles.id, a.id));
}

export const setBibleLanguageArgs = z.object({ id, language: languageSchema.nullable() });
/** The language a translation is in, null for none said (BIBLE-R18). Chosen for the guests of another, it is that no more. */
export async function setBibleLanguage(tx: Tx, a: z.output<typeof setBibleLanguageArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageBibles');
  await tx.update(bibles).set({ language: a.language }).where(eq(bibles.id, a.id));
  await unchoose(tx, a.id, a.language);
}

// ------------------------------------------------------------------ the Bible a guest reads in (LIVE-R84)

const chosenBibles = async (tx: Tx) => watchBibles((await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.id, WATCH_BIBLES_SETTING)))[0]?.value);
const choose = (tx: Tx, chosen: Map<string, string>) => setSetting(tx, WATCH_BIBLES_SETTING, JSON.stringify(Object.fromEntries(chosen)));

/** The choice of a Bible taken back in every language but `lang`. */
async function unchoose(tx: Tx, bible: string, lang: string | null) {
  const chosen = await chosenBibles(tx);
  const kept = new Map([...chosen].filter(([l, b]) => b !== bible || l === lang));
  if (kept.size < chosen.size) await choose(tx, kept);
}

export const setWatchBibleArgs = z.object({ lang: languageSchema, bibleId: id.nullable() });
/**
 * The Bible a guest who reads `lang` has Bible texts in, null for none (LIVE-R84): one of the organisation's, in that
 * very language. One language at a time, so two admins' choices both hold.
 */
export async function setWatchBible(tx: Tx, a: z.output<typeof setWatchBibleArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  if (a.bibleId !== null) {
    const [bible] = await tx.select({ language: bibles.language }).from(bibles).where(eq(bibles.id, a.bibleId));
    if (!bible) throw new MutationError('not-found', 'the Bible is gone');
    if (bibleLanguage(bible.language) !== a.lang) throw new MutationError('invalid-args', 'the Bible is in another language');
  }
  const chosen = await chosenBibles(tx);
  if (a.bibleId === null) chosen.delete(a.lang);
  else chosen.set(a.lang, a.bibleId);
  await choose(tx, chosen);
}
