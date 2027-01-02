// What a public output's page shows of a slide to one who has chosen a language (LIVE-R81, R82, R84): the text in it where
// the slide has it, else the original whole, and which language each text on the page is in.
import { useEffect, useLayoutEffect, useState } from 'react';
import type { PublicSlide, WatchLanguages } from '@gp/core';
import { directionOf } from './watchLanguage.ts';

/** A slide as it is read: its text, or a Bible text's verses, and the credits. */
export interface Reading {
  text: string;
  verses: PublicSlide['verses'];
  /** The text's language: another than the chosen one where it is the original. */
  lang: string;
  dir: 'ltr' | 'rtl' | 'auto';
  credits: string | null;
  /** Undefined where nobody has said: a place is then named in the language of whoever added the passage. */
  creditsLang: string | undefined;
}

/**
 * A translation runs its language's way, whatever it begins with. An original is in its own Bible's language where that
 * is known, else the songs', and then runs as it begins. Where it is not known the verses in the chosen language are
 * read all the same: a Bible text is not in the songs' language for that.
 */
export function readingOf(slide: PublicSlide, { lang, original }: { lang: string; original: string }): Reading {
  const own = slide.lang ?? original;
  const known = slide.kind === 'bible' ? slide.lang : original;
  // A place is named in Swedish to who reads Swedish and in English to everyone else, as the server writes it.
  const names = lang === 'sv' ? 'sv' : 'en';
  const translation = lang === known ? undefined : slide.translations?.find((l) => l.lang === lang);
  if (translation) {
    const { text, verses = null, credits } = translation;
    const signed = credits === undefined ? { credits: slide.credits, creditsLang: own } : { credits, creditsLang: names };
    return { text, verses, lang, dir: directionOf(lang), ...signed };
  }
  const place = slide.places?.[names];
  const signed = place === undefined ? { credits: slide.credits, creditsLang: slide.kind === 'bible' ? undefined : own } : { credits: place, creditsLang: names };
  return { text: slide.text, verses: slide.verses, lang: own, dir: slide.lang ? directionOf(own) : 'auto', ...signed };
}

/** Whether a Bible slide's verses may still be on their way to one who reads `lang`: the server sends the slide first, as it came. */
export const awaitsVerses = (slide: PublicSlide, languages: WatchLanguages, lang: string): boolean =>
  slide.kind === 'bible' && slide.lang === undefined && !slide.translations && !!languages.bibles?.includes(lang);

/** The longest a Bible slide waits for its verses: as long as a song's report waits for its translations (slideTranslations.ts). */
const VERSES_WAIT_MS = 150;

/** Shows the newest that waits once the first of them has waited VERSES_WAIT_MS, so slides changed quickly never put it off. */
export class VersesWait<T> {
  private newest: T | undefined;
  private due: ReturnType<typeof setTimeout> | undefined;

  constructor(private show: (newest: T) => void) {}

  waitsFor(newest: T): void {
    this.newest = newest;
    this.due ??= setTimeout(() => {
      this.due = undefined;
      this.show(this.newest as T);
    }, VERSES_WAIT_MS);
  }

  /** Nothing waits any longer. */
  stop(): void {
    clearTimeout(this.due);
    this.due = undefined;
  }
}

/** `newest`, or while it `waits` what was shown before it, for VERSES_WAIT_MS at most (`VersesWait`). */
export function useShown<T>(newest: T, waits: boolean): T {
  const [shown, setShown] = useState(newest);
  const [wait] = useState(() => new VersesWait<T>((next) => setShown(() => next)));
  const held = waits && shown !== newest;
  if (!waits && shown !== newest) setShown(() => newest);

  useLayoutEffect(() => {
    if (held) wait.waitsFor(newest);
    else wait.stop();
  }, [wait, held, newest]);
  useEffect(() => () => wait.stop(), [wait]);

  return held ? shown : newest;
}
