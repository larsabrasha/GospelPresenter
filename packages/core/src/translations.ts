// The songs' translations (spec 02 "Translation", SONG-R59 to R70): the languages there are, the two settings that say
// which ones the organisation uses, and whether a part's translation still goes with its text. The rows are
// `song_part_translations` (schema-songs.ts), written by mutators/translations.ts.
import { z } from 'zod';
import { CUSTOM_LIMITS } from './custom-slides.ts';
import { FIELD_RULES } from './mutation.ts';
import { utf8Encode } from './platform.ts';
import { readStoredJson } from './stored-json.ts';

/**
 * The languages a song may be written in or translated to: the code (as a browser names it, without its region), and its
 * name in Swedish, in English and in the language itself. More may be added; none is taken out, as its translations are
 * kept, exported and imported by its code (SONG-R64). A longer list is a new LEGACY_FORMAT, so an older app says that a zip
 * is too new for it, not that a translation in it does not read.
 */
export const LANGUAGES = [
  { code: 'sq', sv: 'Albanska', en: 'Albanian', own: 'Shqip' },
  { code: 'am', sv: 'Amhariska', en: 'Amharic', own: 'አማርኛ' },
  { code: 'ar', sv: 'Arabiska', en: 'Arabic', own: 'العربية' },
  { code: 'bs', sv: 'Bosniska', en: 'Bosnian', own: 'Bosanski' },
  { code: 'my', sv: 'Burmesiska', en: 'Burmese', own: 'မြန်မာ' },
  { code: 'da', sv: 'Danska', en: 'Danish', own: 'Dansk' },
  { code: 'en', sv: 'Engelska', en: 'English', own: 'English' },
  { code: 'et', sv: 'Estniska', en: 'Estonian', own: 'Eesti' },
  { code: 'fil', sv: 'Filippinska', en: 'Filipino', own: 'Filipino' },
  { code: 'fi', sv: 'Finska', en: 'Finnish', own: 'Suomi' },
  { code: 'fr', sv: 'Franska', en: 'French', own: 'Français' },
  { code: 'el', sv: 'Grekiska', en: 'Greek', own: 'Ελληνικά' },
  { code: 'he', sv: 'Hebreiska', en: 'Hebrew', own: 'עברית' },
  { code: 'hi', sv: 'Hindi', en: 'Hindi', own: 'हिन्दी' },
  { code: 'id', sv: 'Indonesiska', en: 'Indonesian', own: 'Bahasa Indonesia' },
  { code: 'is', sv: 'Isländska', en: 'Icelandic', own: 'Íslenska' },
  { code: 'it', sv: 'Italienska', en: 'Italian', own: 'Italiano' },
  { code: 'ja', sv: 'Japanska', en: 'Japanese', own: '日本語' },
  { code: 'zh', sv: 'Kinesiska', en: 'Chinese', own: '中文' },
  { code: 'rw', sv: 'Kinyarwanda', en: 'Kinyarwanda', own: 'Ikinyarwanda' },
  { code: 'ko', sv: 'Koreanska', en: 'Korean', own: '한국어' },
  { code: 'hr', sv: 'Kroatiska', en: 'Croatian', own: 'Hrvatski' },
  { code: 'ku', sv: 'Kurdiska (kurmanji)', en: 'Kurdish (Kurmanji)', own: 'Kurdî (Kurmancî)' },
  { code: 'ckb', sv: 'Kurdiska (sorani)', en: 'Kurdish (Sorani)', own: 'کوردیی ناوەندی' },
  { code: 'lv', sv: 'Lettiska', en: 'Latvian', own: 'Latviešu' },
  { code: 'lt', sv: 'Litauiska', en: 'Lithuanian', own: 'Lietuvių' },
  { code: 'nl', sv: 'Nederländska', en: 'Dutch', own: 'Nederlands' },
  { code: 'nb', sv: 'Norska', en: 'Norwegian', own: 'Norsk' },
  { code: 'om', sv: 'Oromo', en: 'Oromo', own: 'Afaan Oromoo' },
  { code: 'fa', sv: 'Persiska', en: 'Persian', own: 'فارسی' },
  { code: 'pl', sv: 'Polska', en: 'Polish', own: 'Polski' },
  { code: 'pt', sv: 'Portugisiska', en: 'Portuguese', own: 'Português' },
  { code: 'ro', sv: 'Rumänska', en: 'Romanian', own: 'Română' },
  { code: 'ru', sv: 'Ryska', en: 'Russian', own: 'Русский' },
  { code: 'sr', sv: 'Serbiska', en: 'Serbian', own: 'Српски' },
  { code: 'so', sv: 'Somaliska', en: 'Somali', own: 'Soomaali' },
  { code: 'es', sv: 'Spanska', en: 'Spanish', own: 'Español' },
  { code: 'sv', sv: 'Svenska', en: 'Swedish', own: 'Svenska' },
  { code: 'sw', sv: 'Swahili', en: 'Swahili', own: 'Kiswahili' },
  { code: 'ta', sv: 'Tamil', en: 'Tamil', own: 'தமிழ்' },
  { code: 'th', sv: 'Thailändska', en: 'Thai', own: 'ไทย' },
  { code: 'ti', sv: 'Tigrinska', en: 'Tigrinya', own: 'ትግርኛ' },
  { code: 'cs', sv: 'Tjeckiska', en: 'Czech', own: 'Čeština' },
  { code: 'tr', sv: 'Turkiska', en: 'Turkish', own: 'Türkçe' },
  { code: 'de', sv: 'Tyska', en: 'German', own: 'Deutsch' },
  { code: 'uk', sv: 'Ukrainska', en: 'Ukrainian', own: 'Українська' },
  { code: 'hu', sv: 'Ungerska', en: 'Hungarian', own: 'Magyar' },
  { code: 'ur', sv: 'Urdu', en: 'Urdu', own: 'اردو' },
  { code: 'vi', sv: 'Vietnamesiska', en: 'Vietnamese', own: 'Tiếng Việt' },
] as const;

export const languageSchema = z.enum(LANGUAGES.map((l) => l.code));

/** The organisation setting that names the language its songs are written in; without it they are in Swedish. */
export const SONG_LANGUAGE_SETTING = 'songLanguage';

/** The organisation setting that lists the languages it translates to: their codes as JSON, in the order they were added. */
export const TRANSLATION_LANGUAGES_SETTING = 'translationLanguages';

/** At most this many languages to translate to. */
export const TRANSLATION_LANGUAGES_MAX = 10;

/** The codes a stored `translationLanguages` lists; none for no row or one that does not read. */
export function translationLanguages(value: string | null | undefined): string[] {
  const codes = z.array(z.unknown()).safeParse(readStoredJson(value ?? ''));
  return codes.success ? [...new Set(codes.data.flatMap((c) => languageSchema.safeParse(c).data ?? []))] : [];
}

/** What the two settings say (SONG-R59), from their rows [id, value]: the songs' language, and the others they are translated to. */
export function songLanguages(rows: readonly (readonly unknown[])[]): { original: string; translated: string[] } {
  const value = (id: string) => rows.find((r) => r[0] === id)?.[1];
  const original = languageSchema.safeParse(value(SONG_LANGUAGE_SETTING)).data ?? 'sv';
  const listed = value(TRANSLATION_LANGUAGES_SETTING);
  return { original, translated: translationLanguages(typeof listed === 'string' ? listed : null).filter((l) => l !== original) };
}

/** The organisation setting that says which Bible a guest reads in, by language (LIVE-R84): `{ lang: bibleId }` as JSON. */
export const WATCH_BIBLES_SETTING = 'watchBibles';

/** The Bibles a stored `watchBibles` names, by language; none for no row or one that does not read. */
export function watchBibles(value: string | null | undefined): Map<string, string> {
  const chosen = z.record(z.string(), z.unknown()).safeParse(readStoredJson(value ?? ''));
  return new Map(Object.entries(chosen.data ?? {}).flatMap(([lang, id]) => (languageSchema.safeParse(lang).success && typeof id === 'string' ? [[lang, id]] : [])));
}

/** Whether `value` is a `watchBibles` as its mutator writes it, and each Bible in it `isIn` its language. */
export function isWatchBibles(value: string, isIn: (bibleId: string, lang: string) => boolean): boolean {
  const chosen = [...watchBibles(value)];
  return JSON.stringify(Object.fromEntries(chosen)) === value && chosen.every(([lang, id]) => isIn(id, lang));
}

/** A Bible's language as the app names it: a file says `swe` or `en-GB` where the app says `sv` and `en`. Null for none, or one the app has not. */
export function bibleLanguage(language: string | null): string | null {
  try {
    const code = new Intl.Locale(language ?? '').language;
    return languageSchema.safeParse(code === 'no' ? 'nb' : code).data ?? null;
  } catch {
    return null; // no language tag
  }
}

/** Whether `value` is a `translationLanguages` as its mutators write it: known codes, each once, not too many. */
export function isTranslationLanguages(value: string): boolean {
  const codes = translationLanguages(value);
  return codes.length <= TRANSLATION_LANGUAGES_MAX && JSON.stringify(codes) === value;
}

/** A translation's id: one a part and language. */
export const translationId = (partId: string, lang: string) => `${partId}:${lang}`;

/** What a translation holds, wherever it comes from: a language there is, a text that is not blank, and its original. */
export const translationSchema = z.object({
  lang: languageSchema,
  content: z
    .string()
    .max(FIELD_RULES.partContent.max)
    .refine((s) => s.trim() !== ''),
  sourceText: z.string().max(FIELD_RULES.partContent.max),
});

/** What the translations of texts on pages belong to (`text_translations`, docs/custom-slides.md): a slideshow or an overlay. */
export const TEXT_OWNERS = ['slide', 'overlay'] as const;
export type TextOwner = (typeof TEXT_OWNERS)[number];

/** The most characters of such a translation: twice a text's own, as some languages take more room. */
export const TEXT_TRANSLATION_MAX = 2 * CUSTOM_LIMITS.text;

/** Its id: one a text and language. */
export const textTranslationId = (ownerId: string, elementId: string, lang: string) => `${ownerId}:${elementId}:${lang}`;

/** What one holds, wherever it comes from, as `translationSchema` says of a part's. */
export const textTranslationSchema = z.object({
  kind: z.enum(TEXT_OWNERS),
  lang: languageSchema,
  content: z
    .string()
    .max(TEXT_TRANSLATION_MAX)
    .refine((s) => s.trim() !== ''),
  sourceText: z.string().max(CUSTOM_LIMITS.text),
});

/** A song's translation as its versions hold it, its original written out; a slideshow's or an overlay's, `partId` its text's id. */
export interface TranslationRow {
  partId: string;
  lang: string;
  content: string;
  sourceText: string;
}

/**
 * The most a song's translations may take, originals included, as UTF-8 of the JSON a version keeps them in (SONG-R66). A
 * version is one value, and a Durable Object and an import take 2 MB: this leaves the other half to the song itself,
 * whose 50 parts of 5 000 characters and 10 arrangements take at most that. A slideshow's, or an overlay's, take no more.
 */
export const TRANSLATIONS_MAX_BYTES = 1_000_000;

/** Whether a song's translations keep to TRANSLATIONS_MAX_BYTES. */
export const translationsFit = (rows: readonly TranslationRow[]) => utf8Encode(JSON.stringify(rows)).length <= TRANSLATIONS_MAX_BYTES;

/** A text's lines as `translationState` compares them: without white space at their ends, and without the blank ones. */
const linesOf = (text: string) =>
  text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l !== '');

/**
 * Whether a part whose text is `original` has a translation that goes with it (SONG-R62): `missing` without one,
 * `review` where the part's text is another than the one it was made from, else `ready`. Worked out each time and kept
 * nowhere, so a change of the original that is undone makes the translation ready again.
 */
export function translationState(original: string, translation: { sourceText: string } | undefined): 'missing' | 'review' | 'ready' {
  if (!translation) return 'missing';
  return linesOf(translation.sourceText).join('\n') === linesOf(original).join('\n') ? 'ready' : 'review';
}

/** Whether there is anything in `text` to translate: a time or a number alone is the same in every language. */
export const hasLetters = (text: string): boolean => /\p{L}/u.test(text);

/** The lines of the text a translation was made from that `original` no longer has: "Förut stod det". None where lines were only added or moved. */
export function linesGone(sourceText: string, original: string): string[] {
  const now = new Set(linesOf(original));
  return linesOf(sourceText).filter((l) => !now.has(l));
}

/** How far a song is translated to a language: how many of its parts with text have a translation, and whether one is to be looked over. */
export interface TranslationProgress {
  state: 'review' | 'none' | 'some' | 'ready';
  done: number;
  of: number;
}

/** A song's `TranslationProgress` in `lang`; a part without text has nothing to translate and is not counted (SONG-R69). */
export function translationProgress(parts: readonly { id: string; content: string }[], translations: readonly TranslationRow[], lang: string): TranslationProgress {
  const own = new Map(translations.filter((t) => t.lang === lang).map((t) => [t.partId, t]));
  const states = parts.filter((p) => p.content.trim() !== '').map((p) => translationState(p.content, own.get(p.id)));
  const done = states.filter((s) => s !== 'missing').length;
  const state = states.includes('review') ? 'review' : done === 0 ? 'none' : done < states.length ? 'some' : 'ready';
  return { state, done, of: states.length };
}

/** A whole song's text pasted in, divided into its parts' at the blank lines (SONG-R70): each without blank lines around it. */
export function pastedParagraphs(text: string): string[] {
  const paragraphs: string[][] = [[]];
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (line.trim() !== '') paragraphs.at(-1)!.push(line.trimEnd());
    else if (paragraphs.at(-1)!.length) paragraphs.push([]);
  }
  return paragraphs.filter((p) => p.length).map((p) => p.join('\n'));
}

/**
 * A text pasted in as the changes to make, `paste` and then `each` (SONG-R67, R70). `paste` writes every part there is, one
 * version kept first, and leaves out a part someone has removed by the time it runs on the server. `each` is every
 * part's text on its own, in place of itself: it changes nothing where `paste` wrote it, and is refused for a part that
 * is gone, so the writer hears of it while the rest is saved.
 */
export function pasteChanges(songId: string, lang: string, parts: { partId: string; content: string; sourceText: string }[]) {
  return { paste: { songId, lang, parts }, each: parts.map((p) => ({ ...p, lang, replaces: p.content })) };
}
