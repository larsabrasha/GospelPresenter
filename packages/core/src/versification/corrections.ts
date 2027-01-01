// What SIL's files (tables.ts) do not say of the verses' numbers, found by holding whole Bibles against STEPBible's
// TVTMS ("Translators Versification Traditions with Methodology for Standardisation", Tyndale House Cambridge, CC BY 4.0,
// github.com/STEPBible/STEPBible-Data) and against their own words (docs/bibles-and-themes.md, "Verses that are numbered
// differently"). Kept apart, so that the tables stay as SIL has them.
import type { VERSIFICATIONS } from './tables.ts';

/** Links a tradition lacks, written as in tables.ts and read after its own. */
export const ADDED: Partial<Record<keyof typeof VERSIFICATIONS, string>> = {
  // The greeting in verse 12 is two verses in English Bibles (TVTMS, "2Co.13:12-13"). SIL's `eng` has the chapter end at 14
  // but not why, so the blessing in verse 13 was taken for "All the saints greet you".
  eng: '=2CO 13:12=13:12 13:13=13:12 13:14=13:13',
};

/**
 * Verses that are one in `org`, which a Bible's number goes by on its way to another's: two Bibles that both have them in two
 * keep each its number, where the way by `org` would give both for either. (It still does at Song of Songs 6:12 and 7:1, where
 * what is shown is right, and the verse beside it comes too.)
 */
export const ONE_IN_ORG: ReadonlySet<string> = new Set(['2CO 13:12', '2CO 13:13', 'ACT 19:40', 'ACT 19:41']);

/**
 * Verses a tradition has in another order, though not every Bible with its chapters does: the original in one that may follow
 * it. The Vulgate has the meek before those who mourn, which TVTMS says nothing of.
 */
export const MAY_BE_TURNED: Readonly<Record<string, ReadonlySet<string>>> = { vul: new Set(['MAT 5:4', 'MAT 5:5']) };

/**
 * Verses that Bibles which number alike divide, or order, each in its own way. Neither the numbers nor the lengths tell
 * which way a Bible has them, so they are the original in every one.
 */
export const DIVIDED_OTHERWISE: ReadonlySet<string> = new Set([
  'NUM 20:29', // Luther 1912: Aaron's death, which others have in 28
  'MAT 23:13', // the World English Bible has 13 and 14 in the other order
  'MAT 23:14',
  'PHP 1:16', // the two halves changed places in the later Greek text
  'PHP 1:17',
]);

/**
 * Verses that are divided, or ordered, in two ways, where a Bible's own lengths tell which: as most have them if verse
 * `long` is at least `least` times as long as verse `short`. Both Bibles must be, or they are the original. In brackets
 * what 65 Bibles measured, the highest of those that have it otherwise and the lowest of the rest; `least` is nearer the latter.
 */
export const TOLD_BY_LENGTH: readonly { b: string; c: number; verses: readonly number[]; long: number; short: number; least: number }[] = [
  // Kulish and a few more have 22 and 23 in the other order (0.71, 1.17).
  { b: 'JDG', c: 20, verses: [22, 23], long: 23, short: 22, least: 1.1 },
  // The Russian Synodal: the couches, which others have in 6, and the drinks with the law on them in 8 (0.45, 0.61).
  { b: 'EST', c: 1, verses: [7], long: 7, short: 8, least: 0.55 },
  // Luther 1912: "I have come that they may have life"; the good shepherd is in 12 (0.82, 1.27).
  { b: 'JHN', c: 10, verses: [11, 12], long: 10, short: 11, least: 1.15 },
  // The Swedish of 1917: "Jesus wept" is the end of 34, and the next ones are one off (0.52, 1.50).
  { b: 'JHN', c: 11, verses: [34, 35, 36, 37], long: 36, short: 35, least: 1.3 },
];

/** Any of these words, whole. Not by `\b` and `\w`, which know the letters of English alone: `ü` is none of theirs. */
const anyOf = (...words: string[]) => new RegExp(`(?<!\\p{L})(?:${words.join('|')})(?!\\p{L})`, 'iu');

/**
 * What a Bible is known by that divides or orders verses in its own way in more places than can be listed, with nothing in
 * its numbers or lengths to show it: the words it has in one of those very places. So it is known whatever its file is
 * called and however it is revised elsewhere, and so is another one with the same fault. One is enough, and then the whole
 * Bible is the original. Each Bible has one in either Testament, for a file with that one alone; a Septuagint has only the Old.
 */
export const GOES_ITS_OWN_WAY: readonly { b: string; c: number; v: number; says: RegExp }[] = [
  // The meek, where others have those who mourn: the Vulgate, and those that follow it, as the Douay-Rheims, the néo-Crampon
  // and Wycliffe's do. By the word for them in the languages that have Bibles made from it, or may.
  {
    b: 'MAT',
    c: 5,
    v: 4,
    says: anyOf(
      'meeke?', // English
      'm[iy]lde?',
      'gentle',
      'mites', // Latin
      'doux', // French
      'débonnaires',
      'sanftm\\p{L}+', // German
      'mansos', // Spanish, Portuguese
      'humildes',
      'mansueti', // Italian
      'miti',
      'cisi', // Polish
      'zachtmoedigen', // Dutch
    ),
  },
  // "He will strike, and he will cure us", where others have the third day: the Douay-Rheims, the Vulgate, the néo-Crampon.
  { b: 'HOS', c: 6, v: 2, says: anyOf('he will strike', 'percutiet', 'il frappe') },
  // Who curses his father, where others have who steals a man: Wycliffe's, in new spelling and old.
  { b: 'EXO', c: 21, v: 16, says: anyOf('curs[ei]th') },
  // The curtains of the tabernacle, where others have the ark: English Bibles made from the Septuagint, as Brenton's.
  { b: 'EXO', c: 37, v: 1, says: anyOf('curtains?') },
  // Esau goes out to the field, where others have Rebekah speak: Schlachter 1951.
  { b: 'GEN', c: 27, v: 6, says: anyOf('Esau.*Feld') },
  // "The Spirit is the truth", which other German Bibles have in 6: Schlachter 1951.
  { b: '1JN', c: 5, v: 7, says: anyOf('Geist.*Wahrheit') },
];
