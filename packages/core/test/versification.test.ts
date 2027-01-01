// The same verse in Bibles that number differently (docs/bibles-and-themes.md, "Verses that are numbered differently"):
// the places a congregation meets, by hand, and that nothing unsure is answered.
import { describe, expect, it } from 'vitest';
import { SameVerses } from '../src/versification/same-verses.ts';
import { CHAPTER_BEFORE, madeBooks, textOf, things, WITH_HEADINGS, WITHOUT_HEADINGS, type Layout } from './made-bible.ts';

const bible = (lang: string, layout: Layout) => textOf(madeBooks(lang, layout));
const sv = (layout: Layout = WITH_HEADINGS) => bible('sv', layout);
/** `PSA 51:3` in the other Bible, as the same written form; null where there is no answer. */
function ask(from: ReturnType<typeof bible>, to: ReturnType<typeof bible>, place: string) {
  const [, b, c, v] = /^(\w+) (\d+):(\d+)$/.exec(place)!;
  return new SameVerses(from, to).of({ b: b!, c: Number(c), v: Number(v) })?.map((r) => `${r.b} ${r.c}:${r.v}`) ?? null;
}

/** Romans 13 to 16 with the last three verses at the end, and as Russian Bibles have them, after chapter 14. */
const ROMANS_END: Layout = { ROM: { 13: things('Rom13', 14), 14: things('Rom14', 23), 15: things('Rom15', 33), 16: things('Rom16', 27) } };
const ROMANS_MIDDLE: Layout = { ROM: { 13: things('Rom13', 14), 14: [...things('Rom14', 23), ...things('Rom16', 3, 25)], 15: things('Rom15', 33), 16: things('Rom16', 24) } };

describe('the same verse', () => {
  it.each([
    ['an English Bible, whose psalms have no number for the heading', WITHOUT_HEADINGS, 'PSA 51:1'],
    ['a Russian one, whose psalms are a chapter before', CHAPTER_BEFORE, 'PSA 50:3'],
    ['one that numbers alike', WITH_HEADINGS, 'PSA 51:3'],
  ])('of Psalm 51:3 is found in %s', (_what, layout, place) => {
    expect(ask(sv(), bible('xx', layout), 'PSA 51:3')).toEqual([place]);
  });

  it('is found the other way too: an English 51:1 is a Swedish 51:3', () => {
    expect(ask(bible('en', WITHOUT_HEADINGS), sv(), 'PSA 51:1')).toEqual(['PSA 51:3']);
  });

  it('is none, and no guess, for a psalm’s heading that the other Bible gives no number', () => {
    expect(ask(sv(), bible('en', WITHOUT_HEADINGS), 'PSA 51:1')).toEqual([]);
  });

  it('of Romans 16:25 is 14:24 where the letter’s praise stands after chapter 14', () => {
    expect(ask(sv(ROMANS_END), bible('ru', ROMANS_MIDDLE), 'ROM 16:25')).toEqual(['ROM 14:24']);
  });

  it('of Revelation 12:18 is 13:1 where chapter 12 ends at 17', () => {
    const from = sv({ REV: { 11: things('Rev11', 19), 12: things('Rev12', 18), 13: things('Rev13', 18), 14: things('Rev14', 20) } });
    const to = bible('en', { REV: { 11: things('Rev11', 19), 12: things('Rev12', 17), 13: [['Rev12.18', 'Rev13.1'], ...things('Rev13', 17, 2)], 14: things('Rev14', 20) } });

    expect(ask(from, to, 'REV 12:18')).toEqual(['REV 13:1']);
  });

  it('of Romans 15 is found where the file keeps empty verses at the end of 16, whose text stands after chapter 14', () => {
    const books = madeBooks('en', { ROM: { ...ROMANS_MIDDLE.ROM, 16: things('Rom16', 27) } });
    for (const verse of books[0]!.verses) if (verse[0] === 16 && verse[1] > 24) verse[2] = '';

    expect(['ROM 15:13', 'ROM 16:25'].map((p) => ask(sv(ROMANS_END), textOf(books), p))).toEqual([['ROM 15:13'], ['ROM 14:24']]);
  });

  it('is found where a tradition’s last verse is there but empty, as a file that leaves its text out has it', () => {
    const books = madeBooks('en', WITH_HEADINGS);
    books[0]!.verses.find(([c, v]) => c === 51 && v === 21)![2] = '';

    expect(ask(sv(), textOf(books), 'PSA 51:3')).toEqual(['PSA 51:3']);
  });

  it('is not answered for the two that change places in Philippians 1', () => {
    const letter: Layout = { PHP: { 1: things('Php1', 30), 2: things('Php2', 30), 3: things('Php3', 21), 4: things('Php4', 23) } };

    expect(['PHP 1:15', 'PHP 1:16', 'PHP 1:17'].map((p) => ask(sv(letter), bible('en', letter), p))).toEqual([['PHP 1:15'], null, null]);
  });
});

describe('a Bible with numbers of its own gets no answer', () => {
  it('where its chapters end as no tradition’s do', () => {
    const odd: Layout = { PSA: { 50: things('Ps50', 23), 51: things('Ps51', 17), 52: things('Ps52', 9) } };

    expect(ask(sv(), bible('en', odd), 'PSA 51:3')).toBeNull();
  });

  it('where two verses are joined and another is split, so that the chapter ends as it should', () => {
    const verses = WITH_HEADINGS.PSA![51]! as string[];
    // 51:3 and 4 in one, and one more at the end: every verse between is one off. The traditions fit, so only the lengths tell.
    const odd: Layout = { PSA: { ...WITH_HEADINGS.PSA, 51: [...verses.slice(0, 2), [verses[2]!, verses[3]!], ...verses.slice(4), 'Ps51.20'] } };
    const places = Array.from({ length: 21 }, (_, i) => `PSA 51:${i + 1}`);

    const answers = (layout: Layout) => places.map((p) => ask(sv(), bible('en', layout), p));

    expect(answers(WITH_HEADINGS)).toEqual(places.map((p) => [p]));
    expect(answers(odd).filter((a) => a !== null)).toEqual([]);
  });

  it('where the next number is skipped, as a file with “5-6” in one leaves it', () => {
    const books = madeBooks('en', WITH_HEADINGS);
    books[0]!.verses = books[0]!.verses.filter(([c, v]) => !(c === 51 && v === 6));

    expect(ask(sv(), textOf(books), 'PSA 51:5')).toBeNull();
  });

  it('where a chapter’s numbers are out of order', () => {
    const books = madeBooks('en', WITH_HEADINGS);
    const at = books[0]!.verses.findIndex(([c, v]) => c === 51 && v === 7);
    books[0]!.verses.splice(at, 2, books[0]!.verses[at + 1]!, books[0]!.verses[at]!);

    expect(ask(sv(), textOf(books), 'PSA 51:7')).toBeNull();
  });

  it('where the verse is missing, or the whole book is', () => {
    const books = madeBooks('en', WITH_HEADINGS);
    books[0]!.verses.find(([c, v]) => c === 51 && v === 4)![2] = ' ';

    expect([ask(sv(), textOf(books), 'PSA 51:4'), ask(sv(), textOf([]), 'PSA 51:4')]).toEqual([null, null]);
  });
});
