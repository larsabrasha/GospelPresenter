// A Bible item's verses in another Bible (docs/bibles-and-themes.md, "A guest's own Bible"): an item keeps only its text
// and its verses' numbers (`BibleItemContent`), so which verses they are is read from its title and held against the
// Bible's own text, and the same ones are then found in the guest's. Nothing is guessed: what does not fit to the
// letter has no answer, and the guest reads the original. Only the server imports this, for its tables are some 28 kB
// that no device needs (packages/architecture holds it to that).
import { bibleSlideText, bibleTitle, NO_ABBREVIATION, type BibleItemContent, type BibleSlide } from './bible.ts';
import { PUBLIC_SLIDE_LIMITS, type PublicTranslation } from './live-protocol.ts';
import { BibleText } from './versification/bible-text.ts';
import { SameVerses } from './versification/same-verses.ts';
import type { VerseRef } from './versification/schemes.ts';
import { verseSearchPlanView } from './views/slides-bible.ts';

export { BibleText, type VerseRef };

/** An item's verses, each whole though it is split over two slides, and which of them each slide shows some of. */
export interface Passage {
  verses: { v: number; t: string }[];
  /** The first and the last of a slide's verses, by index; null for a slide that shows none. */
  slides: ([first: number, last: number] | null)[];
}

/** A verse's words as `splitBibleSlides` puts them on slides: one space between them. */
const plain = (text: string) => text.split(' ').filter(Boolean).join(' ');

/** The verses of an item's slides; null where it begins within one, whose number is not there. */
export function passageOf(content: BibleItemContent): Passage | null {
  const verses: Passage['verses'] = [];
  const slides = content.slides.map((runs): [number, number] | null => {
    if (!runs.length) return null;
    const first = runs[0]!.n === null ? verses.length - 1 : verses.length;
    for (const { n, t } of runs) {
      if (n !== null) verses.push({ v: n, t });
      else if (verses.length) verses.at(-1)!.t += ` ${t}`;
    }
    return [first, verses.length - 1];
  });
  if (!verses.length || slides.some((s) => s && s[0] < 0)) return null;
  return { verses: verses.map(({ v, t }) => ({ v, t: plain(t) })), slides };
}

type Stored = readonly [chapter: number, verse: number, text: string];

/** Whether `stored` from `at` on is the passage: the same numbers and the same words, verse for verse. */
const isPassage = (stored: readonly Stored[], at: number, { verses }: Passage) =>
  at + verses.length <= stored.length && verses.every(({ v, t }, i) => stored[at + i]![1] === v && plain(stored[at + i]![2]) === t);

const refsAt = (bible: BibleText, b: string, at: number, { verses }: Passage): VerseRef[] => bible.verses(b).slice(at, at + verses.length).map(([c, v]) => ({ b, c, v }));

/** The verses of `bible` that an item's title names; null where they do not have the passage's very numbers and text. Reads one book. */
export function passageAt(passage: Passage, title: string, bible: BibleText): VerseRef[] | null {
  const named = verseSearchPlanView({ query: title, available: bible.books });
  if (named?.codes.length !== 1) return null;
  const [b, [chapter, verse]] = [named.codes[0]!, named.from as [number, number]];
  const at = bible.verses(b).findIndex(([c, v]) => c > chapter || (c === chapter && v >= verse));
  return at >= 0 && isPassage(bible.verses(b), at, passage) ? refsAt(bible, b, at, passage) : null;
}

/**
 * For an item whose title does not say: the one place in `bible` that has the passage. Null where the text is not there,
 * or is in two places. Searches the whole Bible, which takes some 8 ms.
 */
export function passageIn(passage: Passage, bible: BibleText): VerseRef[] | null {
  const longest = passage.verses.reduce((a, { t }) => (t.length > a.length ? t : a), '');
  if (!longest) return null;
  const found = bible.holding(longest).flatMap((b) => {
    const stored = bible.verses(b);
    return stored.flatMap((_, at) => (isPassage(stored, at, passage) ? [[b, at] as const] : []));
  });
  return found.length === 1 ? refsAt(bible, ...found[0]!, passage) : null;
}

/** The Bible a guest reads in, and how its verses are signed. */
export interface GuestBible {
  text: BibleText;
  /** The guest's language, by its code in LANGUAGES. */
  lang: string;
  abbreviation: string;
}

/**
 * Each slide of the passage in the guest's Bible: whole verses, with that Bible's numbers, and the place they are from.
 * Null, the original, for a slide where any verse is not there or not surely the same, or that shows only a psalm's
 * heading: never some of each.
 */
export function guestSlides(passage: Passage, from: BibleText, refs: readonly VerseRef[], to: GuestBible): (PublicTranslation | null)[] {
  const same = new SameVerses(from, to.text);
  return passage.slides.map((shown) => {
    if (!shown) return null;
    const [first, last] = shown;
    if (passage.verses.slice(first, last + 1).some(({ t }) => !t)) return null;
    const found: VerseRef[] = [];
    for (const ref of refs.slice(first, last + 1)) {
      const there = same.of(ref);
      if (!there) return null;
      for (const r of there) if (!found.some((f) => f.b === r.b && f.c === r.c && f.v === r.v)) found.push(r);
    }
    return inARow(found, to.text) ? signed(found, to) : null;
  });
}

/** Where the verses are, and the Bible's abbreviation where it has one. The books' names are Swedish for who reads Swedish, English for everyone else, as the page's own words are. */
export const placeOf = (refs: readonly VerseRef[], lang: string, abbreviation: string): string =>
  [bibleTitle([...refs], lang === 'sv' ? 'sv' : 'en'), abbreviation].filter((t) => t && t !== NO_ABBREVIATION).join(' · ');

/** Whether the verses follow each other in the Bible, as they do on the slide. */
function inARow(refs: readonly VerseRef[], bible: BibleText): boolean {
  const start = refs[0] && bible.indexOf(refs[0]);
  return start !== undefined && refs.every((r, i) => r.b === refs[0]!.b && bible.indexOf(r) === start + i);
}

function signed(refs: readonly VerseRef[], { text, lang, abbreviation }: GuestBible): PublicTranslation | null {
  const verses: BibleSlide = refs.map((r) => ({ n: r.v, t: plain(text.verses(r.b)[text.indexOf(r)]![2]) }));
  const whole = bibleSlideText(verses);
  if (whole.length > PUBLIC_SLIDE_LIMITS.text || verses.length > PUBLIC_SLIDE_LIMITS.segments) return null;
  return { lang, text: whole, verses, credits: placeOf(refs, lang, abbreviation) };
}
