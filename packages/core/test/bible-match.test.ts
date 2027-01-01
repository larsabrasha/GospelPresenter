// A Bible item's slides in a guest's Bible (spec 04, LIVE-R84): which verses an item is, read from its title and its text,
// and whole verses or nothing for each slide.
import { describe, expect, it } from 'vitest';
import { bibleItemTitle, splitBibleSlides, type BibleBookText, type BibleItemContent } from '@gp/core';
import { guestSlides, passageAt, passageIn, passageOf, type BibleText, type Passage } from '../src/bible-match.ts';
import { CHAPTER_BEFORE, madeBooks, said, textOf, WITH_HEADINGS, WITHOUT_HEADINGS } from './made-bible.ts';

const SV = madeBooks('sv', WITH_HEADINGS);
const EN = madeBooks('en', WITHOUT_HEADINGS);
const RU = madeBooks('ru', CHAPTER_BEFORE);

/** An item of Psalm 51's verses `from` to `to` of a Bible, as `addBibleToPresentation` makes it. */
function item(from: number, to: number, books: BibleBookText[] = SV, charsPerSlide?: number) {
  const verses = books[0]!.verses.filter(([c, v]) => c === 51 && v >= from && v <= to).map(([c, v, t]) => ({ b: 'PSA', c, v, t }));
  return { title: bibleItemTitle(verses), content: { translation: 'SV', slides: splitBibleSlides(verses, charsPerSlide) } satisfies BibleItemContent };
}
type Item = { title: string; content: BibleItemContent };
/** As the server asks: where the title says, else in the whole Bible. */
const findPassage = (passage: Passage, title: string, bible: BibleText) => passageAt(passage, title, bible) ?? passageIn(passage, bible);
const found = ({ title, content }: Item, books: BibleBookText[] = SV) =>
  findPassage(passageOf(content)!, title, textOf(books))?.map((r) => `${r.b} ${r.c}:${r.v}`) ?? null;
function inBible({ title, content }: Item, books: BibleBookText[], lang: string) {
  const passage = passageOf(content)!;
  return guestSlides(passage, textOf(SV), findPassage(passage, title, textOf(SV))!, { text: textOf(books), lang, abbreviation: lang.toUpperCase() });
}

describe('an item’s verses', () => {
  it('are those of its title, whichever language its book is named in', () => {
    const reading = item(3, 5);

    expect([found(reading), found({ ...reading, title: 'Psalms 51:3-5' })]).toEqual([
      ['PSA 51:3', 'PSA 51:4', 'PSA 51:5'],
      ['PSA 51:3', 'PSA 51:4', 'PSA 51:5'],
    ]);
  });

  it.each(['Läsning', 'Psaltaren 52:3', 'Psaltaren 51:4', ''])('are found by their text where the title says something else: “%s”', (title) => {
    expect(found({ ...item(3, 3), title })).toEqual(['PSA 51:3']);
  });

  it('are found by their text in no Bible that has it twice', () => {
    const twice = madeBooks('sv', WITH_HEADINGS);
    twice[0]!.verses.find(([c, v]) => c === 52 && v === 3)![2] = said('sv', 'Ps51.1');

    expect([found({ ...item(3, 3), title: 'Läsning' }, twice), found(item(3, 3), twice)]).toEqual([null, ['PSA 51:3']]);
  });

  it('are not known where the Bible’s text is another by now', () => {
    const revised = madeBooks('sv', WITH_HEADINGS);
    revised[0]!.verses.find(([c, v]) => c === 51 && v === 4)![2] += ' nytt';

    expect(found(item(3, 5), revised)).toBeNull();
  });

  it('are not known where its number is another than the text’s', () => {
    const reading = item(3, 3);
    reading.content.slides[0]![0]!.n = 4;

    expect(found(reading)).toBeNull();
  });

  it('are not known where it begins within a verse, or has no text', () => {
    expect([passageOf({ translation: 'SV', slides: [[{ n: null, t: 'mitt i' }]] }), passageOf({ translation: 'SV', slides: [] })]).toEqual([null, null]);
  });

  it('are not known from a number without a text', () => {
    expect(found({ title: 'Psaltaren 51:3', content: { translation: 'SV', slides: [[{ n: 3, t: '' }]] } })).toBeNull();
  });
});

describe('a slide in the guest’s Bible', () => {
  it('has the same verses with that Bible’s numbers, and the place in English', () => {
    expect(inBible(item(3, 4), EN, 'en')).toEqual([
      {
        lang: 'en',
        text: `1 ${said('en', 'Ps51.1')} 2 ${said('en', 'Ps51.2')}`,
        verses: [
          { n: 1, t: said('en', 'Ps51.1') },
          { n: 2, t: said('en', 'Ps51.2') },
        ],
        credits: 'Psalms 51:1-2 · EN',
      },
    ]);
  });

  it('has the place in Swedish for who reads Swedish', () => {
    expect(inBible(item(3, 3), SV, 'sv')[0]!.credits).toBe('Psaltaren 51:3 · SV');
  });

  it('is found a chapter before in a Russian Bible', () => {
    expect(inBible(item(3, 3), RU, 'ru')[0]).toMatchObject({ verses: [{ n: 3, t: said('ru', 'Ps51.1') }], credits: 'Psalms 50:3 · RU' });
  });

  it('has the whole verse on each of the slides it is split over, and no verse of another slide', () => {
    const [three, four] = [said('sv', 'Ps51.1'), said('sv', 'Ps51.2')];
    const middle = four.indexOf(' ', four.length / 2);
    const slides = [
      [{ n: 3, t: three }, { n: 4, t: four.slice(0, middle) }],
      [{ n: null, t: four.slice(middle + 1) }],
    ];

    const got = inBible({ title: 'Psaltaren 51:3-4', content: { translation: 'SV', slides } }, EN, 'en');

    expect(got.map((s) => s!.text)).toEqual([`1 ${said('en', 'Ps51.1')} 2 ${said('en', 'Ps51.2')}`, `2 ${said('en', 'Ps51.2')}`]);
  });

  it('skips a psalm’s heading the other Bible has no number for, and is the original where there is nothing else', () => {
    const [both] = inBible(item(1, 3, SV, 1000), EN, 'en');
    const [heading] = inBible(item(1, 1), EN, 'en');

    expect([both!.verses!.map((v) => v.n), heading]).toEqual([[1], null]);
  });

  it('is the original where one of its verses is not there, never some of each', () => {
    const books = madeBooks('en', WITHOUT_HEADINGS);
    books[0]!.verses = books[0]!.verses.filter(([c, v]) => !(c === 51 && v === 2));

    expect(inBible(item(3, 5, SV, 1000), books, 'en')).toEqual([null]);
  });
});
