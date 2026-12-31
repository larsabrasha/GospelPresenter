import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { FIELD_RULES } from '../mutation.ts';
import { orgSettings, songPartTranslations, songParts } from '../schema.ts';
import { languageSchema, SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_MAX, TRANSLATION_LANGUAGES_SETTING, translationId, translationLanguages } from '../translations.ts';
import { id, limit, LIMITS, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { keepSongVersion, keepVersionOfPart } from './history.ts';

// ------------------------------------------------------------------ a song's translations (spec 02 SONG-R59 to R65)

// `sourceText` is the original as the writer saw it, never what the part holds where this runs: a translation written
// offline is not to pass for one of a text nobody compared it with (SONG-R61).

const text = z.string().max(FIELD_RULES.partContent.max);

/** Writes one part's translation: a blank text removes it; `sourceText` is taken for a new one, or always (`renew`). */
async function write(tx: Tx, songId: string, t: { partId: string; lang: string; content: string; sourceText: string }, renew: boolean) {
  const rowId = translationId(t.partId, t.lang);
  if (t.content.trim() === '') {
    await tx.delete(songPartTranslations).where(eq(songPartTranslations.id, rowId));
    return;
  }
  await tx
    .insert(songPartTranslations)
    .values({ id: rowId, songId, partId: t.partId, lang: t.lang, content: t.content, sourceText: t.sourceText })
    .onConflictDoUpdate({ target: songPartTranslations.id, set: { content: t.content, ...(renew ? { sourceText: t.sourceText } : {}) } });
}

export const setPartTranslationArgs = z.object({ partId: id, lang: languageSchema, content: text, sourceText: text });
/** The text of a part in `lang`, as it is typed: one there already keeps the original it was made from. */
export async function setPartTranslation(tx: Tx, a: z.output<typeof setPartTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const [p] = await tx.select({ songId: songParts.songId }).from(songParts).where(eq(songParts.id, a.partId));
  if (!p) return; // the part is gone: nothing to translate
  await keepSongVersion(tx, p.songId, ctx);
  await write(tx, p.songId, a, false);
}

export const confirmPartTranslationArgs = z.object({ partId: id, lang: languageSchema, sourceText: text });
/** "Översättningen stämmer": the translation goes with `sourceText`, the original the person saw. */
export async function confirmPartTranslation(tx: Tx, a: z.output<typeof confirmPartTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  await keepVersionOfPart(tx, a.partId, ctx);
  await tx
    .update(songPartTranslations)
    .set({ sourceText: a.sourceText })
    .where(eq(songPartTranslations.id, translationId(a.partId, a.lang)));
}

export const pasteTranslationArgs = z.object({
  songId: id,
  lang: languageSchema,
  parts: z
    .array(z.object({ partId: id, content: text, sourceText: text }))
    .min(1)
    .max(LIMITS.partsPerSong),
});
/**
 * A whole song's text in `lang`, pasted in: each part named takes its text in place of what it had, and the rest are left
 * as they are. The song as it was is always kept first, so "Ersätt texten" loses nothing (SONG-R63).
 */
export async function pasteTranslation(tx: Tx, a: z.output<typeof pasteTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const own = new Set((await tx.select({ id: songParts.id }).from(songParts).where(eq(songParts.songId, a.songId))).map((p) => p.id));
  const parts = a.parts.filter((p) => own.has(p.partId));
  if (!parts.length) return;
  await keepSongVersion(tx, a.songId, ctx, true);
  for (const p of parts) await write(tx, a.songId, { ...p, lang: a.lang }, true);
}

// ------------------------------------------------------------------ the languages

const setSetting = (tx: Tx, setting: string, value: string) => tx.insert(orgSettings).values({ id: setting, value }).onConflictDoUpdate({ target: orgSettings.id, set: { value } });

export const languageArgs = z.object({ lang: languageSchema });

/** The language the songs are written in. */
export async function setSongLanguage(tx: Tx, a: z.output<typeof languageArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  await setSetting(tx, SONG_LANGUAGE_SETTING, a.lang);
}

const listed = async (tx: Tx) => translationLanguages((await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.id, TRANSLATION_LANGUAGES_SETTING)))[0]?.value);

/** One more language to translate to, last in the list; one at a time, so two admins' changes both hold. */
export async function addTranslationLanguage(tx: Tx, a: z.output<typeof languageArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const codes = await listed(tx);
  if (codes.includes(a.lang)) return;
  limit(codes.length >= TRANSLATION_LANGUAGES_MAX, 'languages');
  await setSetting(tx, TRANSLATION_LANGUAGES_SETTING, JSON.stringify([...codes, a.lang]));
}

/** A language out of the list. Its translations are kept, and are there again if it is added again (SONG-R64). */
export async function removeTranslationLanguage(tx: Tx, a: z.output<typeof languageArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const codes = await listed(tx);
  if (codes.includes(a.lang)) await setSetting(tx, TRANSLATION_LANGUAGES_SETTING, JSON.stringify(codes.filter((c) => c !== a.lang)));
}
