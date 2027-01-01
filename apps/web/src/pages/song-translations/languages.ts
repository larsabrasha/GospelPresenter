import { LANGUAGES } from '@gp/core';
import { language, locale } from '../../i18n.ts';

/** A language's name in the page's language ("Ukrainska"); a code the app does not know as it is. */
export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.[language()] ?? code;
}

/** The same within a sentence: Swedish writes a language with a small letter ("på ukrainska"), English does not. */
export function languageInText(code: string): string {
  const name = languageName(code);
  return language() === 'sv' ? name.toLocaleLowerCase(locale()) : name;
}

/** `names` as a sentence lists them: "Chorus, Verse 2 och Bridge". */
export const listed = (names: string[]) => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names);
