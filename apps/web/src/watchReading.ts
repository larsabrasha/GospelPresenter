// What a public output's page shows of a slide to one who has chosen a language (LIVE-R81, R82, R84): the text in it where
// the slide has it, else the original whole, and which language each text on the page is in.
import { useLayoutEffect, useRef, useState } from 'react';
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
  creditsLang: string;
}

/**
 * A translation runs its language's way, whatever it begins with. An original is in its own Bible's language where that
 * is known, else the songs', and then runs as it begins.
 */
export function readingOf(slide: PublicSlide, { lang, original }: { lang: string; original: string }): Reading {
  const own = slide.lang ?? original;
  const translation = lang === own ? undefined : slide.translations?.find((l) => l.lang === lang);
  if (!translation) return { text: slide.text, verses: slide.verses, lang: own, dir: slide.lang ? directionOf(own) : 'auto', credits: slide.credits, creditsLang: own };
  const { text, verses = null, credits } = translation;
  // A place is named in Swedish to who reads Swedish and in English to everyone else, as the server writes it.
  const signed = credits === undefined ? { credits: slide.credits, creditsLang: own } : { credits, creditsLang: lang === 'sv' ? 'sv' : 'en' };
  return { text, verses, lang, dir: directionOf(lang), ...signed };
}

/** Whether a Bible slide's verses may still be on their way to one who reads `lang`: the server sends the slide first, as it came. */
export const awaitsVerses = (slide: PublicSlide, languages: WatchLanguages, lang: string): boolean =>
  slide.kind === 'bible' && slide.lang === undefined && !slide.translations && !!languages.bibles?.includes(lang);

/** The longest a Bible slide waits for its verses: as long as a song's report waits for its translations (slideTranslations.ts). */
const VERSES_WAIT_MS = 150;

/**
 * `newest`, or while it `waits` what was shown before it, for VERSES_WAIT_MS at most. The time is counted from the first
 * that waits, so slides changed quickly never put it off.
 */
export function useShown<T>(newest: T, waits: boolean): T {
  const [shown, setShown] = useState(newest);
  const latest = useRef(newest);
  const held = waits && shown !== newest;
  if (!waits && shown !== newest) setShown(newest);

  useLayoutEffect(() => {
    latest.current = newest;
  }, [newest]);
  useLayoutEffect(() => {
    if (!held) return;
    const due = setTimeout(() => setShown(latest.current), VERSES_WAIT_MS);
    return () => clearTimeout(due);
  }, [held, shown]);

  return held ? shown : newest;
}
