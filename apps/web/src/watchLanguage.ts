// The language a visitor reads the songs in on a public output (LIVE-R80): the one chosen here, else the browser's first
// that there is, else the songs' own. The choice belongs to the device, in localStorage as the text's size
// (watchTextSize.ts), and is a code: another organisation's output may not have it, and then it waits there.
import { LANGUAGES, type WatchLanguages } from '@gp/core';
import type { Language } from './i18n.ts';

const KEY = 'watch-language';

/** What was chosen on this device, whether or not this output has it; null until something is. */
export function getWatchLanguage(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setWatchLanguage(code: string): void {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Storage refused (a private window): the choice lasts until the page closes.
  }
}

/** A browser language's code as LANGUAGES has it: its region dropped, and Norwegian, whichever it is, as the one there is. */
function languageOf(tag: string): string {
  try {
    const { language } = new Intl.Locale(tag);
    return language === 'no' || language === 'nn' ? 'nb' : language;
  } catch {
    return ''; // no language tag at all
  }
}

/** The languages there are to choose between, the songs' own first. */
export const offeredLanguages = (languages: WatchLanguages): string[] => [languages.original, ...languages.translated];

/** What the page is read in, and whether that came from a choice, the browser, or neither. */
export interface PickedLanguage {
  lang: string;
  from: 'choice' | 'browser' | 'none';
}

/** The language to show: the one `chosen` on the device if it is offered, else the first of the browser's that is, else the original. */
export function pickLanguage(languages: WatchLanguages, chosen: string | null, browser: readonly string[]): PickedLanguage {
  const offered = offeredLanguages(languages);
  if (chosen !== null && offered.includes(chosen)) return { lang: chosen, from: 'choice' };
  const first = browser.map(languageOf).find((l) => offered.includes(l));
  return first === undefined ? { lang: languages.original, from: 'none' } : { lang: first, from: 'browser' };
}

/** Whether the list stands open from the start: not once one has chosen, nor for one whose phone is in the songs' own language. */
export const asksLanguage = (languages: WatchLanguages, picked: PickedLanguage): boolean => picked.from === 'none' || (picked.from === 'browser' && picked.lang !== languages.original);

/**
 * The language of the page's own words: Swedish to one who reads Swedish, else English, until someone who knows the
 * other languages has read them in those (issue 68). To one whose language is not offered, as on a page without a choice.
 */
export const wordsIn = (picked: PickedLanguage, page: Language): Language => (picked.from === 'none' ? page : picked.lang === 'sv' ? 'sv' : 'en');

/** A language by its own name; one this page does not know, from a newer server, by its code. */
export const ownName = (code: string): string => LANGUAGES.find((l) => l.code === code)?.own ?? code;

const RIGHT_TO_LEFT: readonly string[] = ['ar', 'ckb', 'fa', 'he', 'ur'];

/** Which way a page in `code` is read. */
export const directionOf = (code: string): 'ltr' | 'rtl' => (RIGHT_TO_LEFT.includes(code) ? 'rtl' : 'ltr');
