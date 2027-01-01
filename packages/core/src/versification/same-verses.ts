// Which verses of one Bible are a verse of another, however each numbers them (docs/bibles-and-themes.md, "Verses that
// are numbered differently"). Never a guess: where the traditions do not say, say different things, or the verses'
// lengths speak against them, there is no answer, and whoever asks shows the original.
import type { BibleText } from './bible-text.ts';
import { DIVIDED_OTHERWISE, MAY_BE_TURNED, ONE_IN_ORG, TOLD_BY_LENGTH } from './corrections.ts';
import { allSchemes, fromOrg, toOrg, type Scheme, type VerseRef } from './schemes.ts';

/** Verses in a row whose lengths are held against those of the verses beside them. */
const WINDOW = 6;
/** How much better the verses beside must fit before the pairing is doubted: this share of its own misfit, or less. */
const DOUBT = 0.8;
/** And by at least this much in all: where every verse is about as long, as in many psalms, chance alone fits a little better. */
const CLEAR = 0.35;
/** From this many verses a chapter is held against those beside as a whole too; fewer rise and fall alike by chance. */
const CHAPTER = 7;
/** A verse this far off its expected length, as a logarithm, is another one: about 2.2 times as long, or as short. */
const TOO_FAR = 0.8;
/** The most one verse's misfit counts, so that a single odd one does not decide for those around it. */
const MOST = 1;
/** Added to every length, so that a word more or less in a very short verse is not much. */
const SHORT = 8;

const key = (r: VerseRef) => `${r.b} ${r.c}:${r.v}`;
const size = (text: string) => Math.log(text.length + SHORT);
const median = (list: readonly number[]) => list.toSorted((a, b) => a - b)[list.length >> 1]!;

/** How alike two rows of lengths rise and fall, from -1 to 1 (Pearson's correlation); 0 where one of them never does. */
function likeness(pairs: readonly (readonly [number, number])[]): number {
  const mean = (at: 0 | 1) => pairs.reduce((n, p) => n + p[at], 0) / pairs.length;
  const [a, b] = [mean(0), mean(1)];
  let [both, one, other] = [0, 0, 0];
  for (const [x, y] of pairs) {
    both += (x - a) * (y - b);
    one += (x - a) ** 2;
    other += (y - b) ** 2;
  }
  return one && other ? both / Math.sqrt(one * other) : 0;
}

/** Two Bibles, the verses of `from` found in `to`. What is worked out for a chapter is kept as long as this is. */
export class SameVerses {
  private fitting = new Map<string, readonly Scheme[]>();
  private doubted = new Map<string, ReadonlySet<number>>();

  constructor(
    private readonly from: BibleText,
    private readonly to: BibleText,
  ) {}

  /**
   * The traditions a Bible may follow in a chapter, told by the last verse's number: those with the whole book's
   * chapters as it has them; without one, those with that chapter and the ones beside it.
   */
  private fits(bible: BibleText, book: string, chapter: number): readonly Scheme[] {
    const at = `${bible === this.from ? 'from' : 'to'} ${book} ${chapter}`;
    const known = this.fitting.get(at);
    if (known) return known;
    const same = (s: Scheme, mine: readonly number[], c: number) => (s.last.get(book)?.[c - 1] ?? 0) === (mine[c - 1] ?? 0);
    const whole = (mine: readonly number[]) => allSchemes().filter((s) => s.last.get(book)?.length === mine.length && mine.every((_, i) => same(s, mine, i + 1)));
    const near = (mine: readonly number[]) =>
      allSchemes().filter((s) => mine[chapter - 1] && same(s, mine, chapter) && (chapter === 1 || same(s, mine, chapter - 1)) && same(s, mine, chapter + 1));
    const ends = bible.last(book);
    const fitting = [...ends.map(whole), ...ends.map(near)].find((list) => list.length) ?? [];
    this.fitting.set(at, fitting);
    return fitting;
  }

  /** Whether a verse is one that Bibles which number alike divide or order otherwise, and `bible` does, or may. */
  private dividedOtherwise(bible: BibleText, ref: VerseRef): boolean {
    const told = TOLD_BY_LENGTH.find((t) => t.b === ref.b && t.c === ref.c && t.verses.includes(ref.v));
    if (!told) return DIVIDED_OTHERWISE.has(key(ref)) || this.fits(bible, ref.b, ref.c).some((s) => MAY_BE_TURNED[s.name]?.has(key(ref)));
    const length = (v: number) => bible.verses(ref.b)[bible.indexOf({ ...ref, v })]?.[2].length ?? 0;
    return !length(told.short) || length(told.long) < length(told.short) * told.least;
  }

  /** What the traditions say, not yet held against the verses' lengths: null where they do not say, or not the same. */
  private numbered(ref: VerseRef): VerseRef[] | null {
    const answers = new Map<string, VerseRef[]>();
    for (const mine of this.fits(this.from, ref.b, ref.c)) {
      const org = toOrg(mine, ref);
      if (!org.length) return null;
      for (const theirs of allSchemes()) {
        const found = theirs === mine && ONE_IN_ORG.has(key(ref)) ? [ref] : org.flatMap((o) => fromOrg(theirs, o));
        if (!found.length || !found.every((r) => this.fits(this.to, r.b, r.c).includes(theirs))) continue;
        const verses = [...new Map(found.filter((r) => r.v > 0).map((r) => [key(r), r])).values()];
        answers.set(verses.map(key).join(), verses);
      }
    }
    return answers.size === 1 ? [...answers.values()][0]! : null;
  }

  /**
   * The verses of a chapter whose lengths speak against the traditions. A long verse is long in every language: where
   * the verses one or two steps beside follow the lengths better for a few verses in a row or for the whole chapter, or
   * one is far too long or short, this Bible has numbers of its own there, which its last ones do not show.
   */
  private doubts(book: string, chapter: number): ReadonlySet<number> {
    const at = `${book} ${chapter}`;
    const known = this.doubted.get(at);
    if (known) return known;
    const pairs = this.from.verses(book).flatMap(([c, v, text]) => {
      const there = c === chapter ? this.numbered({ b: book, c, v }) : null;
      const indexes = there?.map((r) => this.to.indexOf(r)) ?? [];
      if (!there || !indexes.length || indexes.includes(-1)) return [];
      const all = there.map((r, i) => this.to.verses(r.b)[indexes[i]!]![2]).join(' ');
      return [{ v, size: size(text), own: size(all), book: there[0]!.b, index: indexes[0]! }];
    });
    const out = new Set<number>();
    if (pairs.length) {
      const usual = median(pairs.map((p) => p.size - p.own));
      const misfit = (mine: number, other: number) => Math.min(MOST, Math.abs(mine - other - usual));
      const own = pairs.map((p) => misfit(p.size, p.own));
      const alike = likeness(pairs.map((p) => [p.size, p.own]));
      for (const [i, p] of pairs.entries()) if (own[i]! >= TOO_FAR) out.add(p.v);
      for (const step of [-2, -1, 1, 2]) {
        const texts = pairs.map((p) => this.to.verses(p.book)[p.index + step]?.[2]);
        if (pairs.length >= CHAPTER && likeness(pairs.map((p, i) => [p.size, size(texts[i] ?? '')])) >= alike) for (const p of pairs) out.add(p.v);
        const beside = pairs.map((p, i) => (texts[i] === undefined ? MOST : misfit(p.size, size(texts[i]))));
        for (let i = 0; i === 0 || i + WINDOW <= pairs.length; i++) {
          const sum = (list: number[]) => list.slice(i, i + WINDOW).reduce((a, b) => a + b, 0);
          const [theirs, mine] = [sum(beside), sum(own)];
          if (theirs < mine * DOUBT && mine - theirs > CLEAR) for (const p of pairs.slice(i, i + WINDOW)) out.add(p.v);
        }
      }
    }
    this.doubted.set(at, out);
    return out;
  }

  /**
   * The verses of `to` that hold what `ref` does; none for a psalm's heading, which `to` has without a number; null
   * where that is not sure, or `to` does not have them.
   */
  of(ref: VerseRef): VerseRef[] | null {
    if (this.from.goesItsOwnWay() || this.to.goesItsOwnWay()) return null;
    const index = this.from.indexOf(ref);
    if (index < 0 || !this.from.alone(ref.b, index)) return null;
    const there = this.numbered(ref);
    if (!there || this.dividedOtherwise(this.from, ref) || there.some((r) => this.dividedOtherwise(this.to, r)) || this.doubts(ref.b, ref.c).has(ref.v)) return null;
    for (const r of there) {
      const at = this.to.indexOf(r);
      if (at < 0 || !this.to.alone(r.b, at) || this.to.verses(r.b)[at]![2].trim() === '') return null;
    }
    return there;
  }
}
