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
  // The Vulgate has the meek before those who mourn; TVTMS says nothing of it. Seen in the Douay-Rheims, which translates it.
  vul: '=MAT 5:4=5:5 5:5=5:4',
};

/**
 * Verses that Bibles which number alike divide, or order, each in its own way. Neither the numbers nor the lengths tell
 * which way a Bible has them, so they are the original in every one.
 */
export const DIVIDED_OTHERWISE: ReadonlySet<string> = new Set([
  'NUM 20:29', // Luther 1912: Aaron's death, which others have in 28
  'JDG 20:22', // Kulish has 22 and 23 in the other order
  'JDG 20:23',
  'EST 1:7', // the Russian Synodal: the couches, which others have in 6
  'MAT 23:13', // the World English Bible has 13 and 14 in the other order
  'MAT 23:14',
  'JHN 10:11', // Luther 1912: "I have come that they may have life"; the good shepherd is in 12
  'JHN 10:12',
  'JHN 11:34', // the Swedish of 1917: "Jesus wept" is the end of 34, and the next ones are one off
  'JHN 11:35',
  'JHN 11:36',
  'JHN 11:37',
  'PHP 1:16', // the two halves changed places in the later Greek text
  'PHP 1:17',
]);
