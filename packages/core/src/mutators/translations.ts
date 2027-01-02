import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { FIELD_RULES, MutationError } from '../mutation.ts';
import { orgSettings, songPartTranslations, songParts } from '../schema.ts';
import { languageSchema, SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_MAX, TRANSLATION_LANGUAGES_SETTING, translationId, translationLanguages, translationsFit, translationState } from '../translations.ts';
import { id, limit, LIMITS, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { keepSongVersion, songTranslations } from './history.ts';

// ------------------------------------------------------------------ a song's translations (spec 02 SONG-R59 to R66)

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

/** Refuses a change that leaves the song with more translated text than it may have (SONG-R66), once it is written. */
async function requireRoom(tx: Tx, songId: string) {
  if (!translationsFit(await songTranslations(tx, songId))) throw new MutationError('limit', 'the song has as much translated text as it may');
}

/** Refuses a text for a part that is gone, which would otherwise be lost without a word; with no text there is nothing to lose. */
function goneUnless(blank: boolean) {
  if (!blank) throw new MutationError('not-found', 'the part is gone');
}

/** Whether there is a translation `rowId` with a text that is none of `known`. */
async function isAnother(tx: Tx, rowId: string, known: string[]) {
  const [here] = await tx.select({ content: songPartTranslations.content }).from(songPartTranslations).where(eq(songPartTranslations.id, rowId));
  return !!here && !known.includes(here.content);
}

const partOf = async (tx: Tx, partId: string) => (await tx.select({ songId: songParts.songId, content: songParts.content }).from(songParts).where(eq(songParts.id, partId)))[0];

export const setPartTranslationArgs = z.object({ partId: id, lang: languageSchema, content: text, sourceText: text, replaces: text.optional() });
/**
 * The text of a part in `lang`, as it is typed: one there already keeps the original it was made from, so a change of it
 * confirms nothing. Where the writer saw another text than the part has here, it is of that one: a translation written
 * offline takes no other's original.
 *
 * `replaces` is the translation the writer had before them as they began, blank for none (SONG-R67). Where the one here is
 * another, someone wrote at the same time and nobody chose to write over it: a version is then always kept first; and a
 * text for a part that is gone is refused, so its writer is told. Without `replaces` neither is known, and neither done.
 */
export async function setPartTranslation(tx: Tx, a: z.output<typeof setPartTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const p = await partOf(tx, a.partId);
  if (!p) return a.replaces === undefined ? undefined : goneUnless(a.content.trim() === '');
  const unseen = a.replaces !== undefined && (await isAnother(tx, translationId(a.partId, a.lang), [a.replaces, a.content]));
  await keepSongVersion(tx, p.songId, ctx, unseen ? { always: true } : { anyones: true });
  await write(tx, p.songId, a, translationState(p.content, a) === 'review');
  if (a.content.trim() !== '') await requireRoom(tx, p.songId);
}

export const confirmPartTranslationArgs = z.object({ partId: id, lang: languageSchema, content: text, sourceText: text });
/** "Översättningen stämmer": `content` goes with `sourceText`, both as the person saw them; a translation that is another by now is not confirmed. */
export async function confirmPartTranslation(tx: Tx, a: z.output<typeof confirmPartTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const p = await partOf(tx, a.partId);
  if (!p) return;
  await keepSongVersion(tx, p.songId, ctx, { anyones: true });
  await tx
    .update(songPartTranslations)
    .set({ sourceText: a.sourceText })
    .where(and(eq(songPartTranslations.id, translationId(a.partId, a.lang)), eq(songPartTranslations.content, a.content)));
  await requireRoom(tx, p.songId);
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
 * as they are. The song as it was is always kept first, so "Ersätt texten" loses nothing (SONG-R63). Refused when none of
 * the parts is there any more, as the whole text would be lost without a word.
 */
export async function pasteTranslation(tx: Tx, a: z.output<typeof pasteTranslationArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageSongs');
  const own = new Set((await tx.select({ id: songParts.id }).from(songParts).where(eq(songParts.songId, a.songId))).map((p) => p.id));
  const parts = a.parts.filter((p) => own.has(p.partId));
  if (!parts.length) return goneUnless(a.parts.every((p) => p.content.trim() === ''));
  await keepSongVersion(tx, a.songId, ctx, { always: true });
  for (const p of parts) await write(tx, a.songId, { ...p, lang: a.lang }, true);
  if (parts.some((p) => p.content.trim() !== '')) await requireRoom(tx, a.songId);
}

// ------------------------------------------------------------------ the languages

export const setSetting = (tx: Tx, setting: string, value: string) => tx.insert(orgSettings).values({ id: setting, value }).onConflictDoUpdate({ target: orgSettings.id, set: { value } });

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
