// Bibles made up for the tests of the verses' numbers: no real text, but the chapters, the verses' numbers and how long
// each verse is beside the next are as in real ones. What a verse holds is a thing of its own (`Ps51.3`), said in each
// language's words, so a test sees at once whether two verses are the same one.
import type { BibleBookText } from '@gp/core';
import { BibleText } from '../src/bible-match.ts';

/** What each verse of a chapter holds, from verse 1; a verse may hold several things. */
type Chapter = (string | string[])[];
/** By book code, by chapter. */
export type Layout = Record<string, Record<number, Chapter>>;

/** `n` things in a row of one chapter, named from `from`. */
export const things = (of: string, n: number, from = 1) => Array.from({ length: n }, (_, i) => `${of}.${i + from}`);

/** How many words a thing takes, the same in every language: from 4 to 32, one unlike the next. */
function wordsIn(thing: string): number {
  let h = 7;
  for (const ch of thing) h = (h * 31 + ch.charCodeAt(0)) % 100_003;
  return 4 + ((h * 7919) % 29);
}

/** A thing said in a language: `sv:Ps51.3 ord ord …`. */
export const said = (lang: string, thing: string) => [`${lang}:${thing}`, ...Array.from({ length: wordsIn(thing) }, (_, i) => `${lang}${i}`)].join(' ');

/** The books of a Bible in `lang` with this layout, as the app keeps them. */
export function madeBooks(lang: string, layout: Layout): BibleBookText[] {
  return Object.entries(layout).map(([code, chapters]) => ({
    code,
    verses: Object.entries(chapters).flatMap(([c, verses]) =>
      verses.map((holds, i): [number, number, string] => [Number(c), i + 1, [holds].flat().map((thing) => said(lang, thing)).join(' ')]),
    ),
  }));
}

/** Books as they are looked up, read from nothing but memory. */
export function textOf(books: readonly BibleBookText[]): BibleText {
  const chunks = new Map(books.map((b) => [b.code, JSON.stringify(b.verses)]));
  return new BibleText([...chunks.keys()], (book) => chunks.get(book) ?? null, (json) => [...chunks].filter(([, chunk]) => chunk.includes(json)).map(([book]) => book));
}

/** Psalms 50 to 52 with their headings as verses of their own, as Hebrew, Swedish and German Bibles number them. */
export const WITH_HEADINGS: Layout = { PSA: { 50: things('Ps50', 23), 51: ['Ps51.a', 'Ps51.b', ...things('Ps51', 19)], 52: ['Ps52.a', 'Ps52.b', ...things('Ps52', 9)] } };
/** The same as English Bibles number them: the headings have no number, and are not kept. */
export const WITHOUT_HEADINGS: Layout = { PSA: { 50: things('Ps50', 23), 51: things('Ps51', 19), 52: things('Ps52', 9) } };
/** The same as Russian Bibles do: with the headings, in the chapter before. */
export const CHAPTER_BEFORE: Layout = { PSA: { 49: WITH_HEADINGS.PSA![50]!, 50: WITH_HEADINGS.PSA![51]!, 51: WITH_HEADINGS.PSA![52]! } };
