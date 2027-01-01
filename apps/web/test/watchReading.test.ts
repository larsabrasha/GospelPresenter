// What a public output's page shows of a slide to one who has chosen a language (watchReading.ts, LIVE-R81, R82, R84).
import { describe, expect, it } from 'vitest';
import type { PublicSlide } from '@gp/core';
import { awaitsVerses, readingOf } from '../src/watchReading.ts';

const slide = (over: Partial<PublicSlide>): PublicSlide => ({ kind: 'song', text: 'Ljuset vaknar', verses: null, image: null, credits: 'Text: Anna Exempel', themeId: 'classic', overlay: null, ...over });
const SWEDISH = [{ n: 2, t: 'HERRE, huru många äro icke mina ovänner!' }];
const ENGLISH = [{ n: 1, t: 'LORD, how my adversaries have increased!' }];
const bible = (over: Partial<PublicSlide> = {}) => slide({ kind: 'bible', text: '2 HERRE, huru många', verses: SWEDISH, credits: 'Psaltaren 3:2 · SV1917', ...over });
const IN_ENGLISH = { lang: 'en', text: '1 LORD, how my adversaries have increased!', verses: ENGLISH, credits: 'Psalms 3:1 · WEB' };
const inSwedish = { lang: 'sv', text: '2 HERRE, huru många äro icke mina ovänner!', verses: SWEDISH, credits: 'Psaltaren 3:2 · SV1917' };
const reads = (lang: string, original = 'sv') => ({ lang, original });

describe('a slide to one who has chosen a language', () => {
  it('is a song in it, with the credits as they are (LIVE-R81)', () => {
    const song = slide({ translations: [{ lang: 'en', text: 'The light awakes' }] });

    expect(readingOf(song, reads('en'))).toEqual({ text: 'The light awakes', verses: null, lang: 'en', dir: 'ltr', credits: 'Text: Anna Exempel', creditsLang: 'sv' });
  });

  it("is a song in its own language, running as it begins, where it is not translated (LIVE-R82)", () => {
    expect(readingOf(slide({}), reads('en'))).toEqual({ text: 'Ljuset vaknar', verses: null, lang: 'sv', dir: 'auto', credits: 'Text: Anna Exempel', creditsLang: 'sv' });
  });

  it("is a Bible text's verses in the guest's Bible, with its numbers and its place (LIVE-R84)", () => {
    const read = readingOf(bible({ lang: 'sv', translations: [IN_ENGLISH] }), reads('en'));

    expect(read).toEqual({ text: IN_ENGLISH.text, verses: ENGLISH, lang: 'en', dir: 'ltr', credits: 'Psalms 3:1 · WEB', creditsLang: 'en' });
  });

  it('runs from the right in Arabic, its place in English as the book is named there (LIVE-R84)', () => {
    const arabic = { lang: 'ar', text: '1 يا رب', verses: [{ n: 1, t: 'يا رب' }], credits: 'Psalms 3:1 · VD' };

    expect(readingOf(bible({ lang: 'sv', translations: [arabic] }), reads('ar'))).toMatchObject({ lang: 'ar', dir: 'rtl', creditsLang: 'en' });
  });

  it("is the whole original, never some of each, where the guest's Bible has no answer (LIVE-R84)", () => {
    const read = readingOf(bible({ lang: 'sv', translations: [IN_ENGLISH] }), reads('uk'));

    expect(read).toMatchObject({ verses: SWEDISH, lang: 'sv', credits: 'Psaltaren 3:2 · SV1917', creditsLang: 'sv' });
  });

  it.each([
    ["its Bible's, where that is known", 'en', 'uk', 'en', 'ltr'],
    ["its Bible's, which runs from the right", 'ar', 'uk', 'ar', 'rtl'],
    ["the songs', where it is not", undefined, 'uk', 'sv', 'auto'],
  ])('has the original of a Bible text in %s (LIVE-R84)', (_what, lang, guest, expected, dir) => {
    expect(readingOf(bible({ lang }), reads(guest))).toMatchObject({ lang: expected, creditsLang: expected, dir });
  });

  it('is in Swedish for one who reads Swedish, where an English Bible is on the screen (LIVE-R84)', () => {
    const shown = bible({ text: '1 LORD', verses: ENGLISH, credits: 'Johannes 3:16 · WEB', lang: 'en', translations: [inSwedish] });

    expect(readingOf(shown, reads('sv'))).toMatchObject({ verses: SWEDISH, lang: 'sv', creditsLang: 'sv' });
  });
});

describe('a Bible slide whose verses may be on their way (LIVE-R84)', () => {
  const languages = { original: 'sv', translated: ['en', 'uk'], bibles: ['sv', 'en'] };

  it.each([
    ['one whose language has a Bible', bible(), 'en', true],
    ["one who reads the songs' own language, which has one too", bible(), 'sv', true],
    ['one whose language has none', bible(), 'uk', false],
    ['one who has them', bible({ lang: 'sv', translations: [IN_ENGLISH] }), 'en', false],
    ['one who is told that there are none', bible({ lang: 'sv' }), 'en', false],
    ['one who is sent a song', slide({}), 'en', false],
  ])('is waited for by %s: %#', (_who, shown, lang, expected) => {
    expect(awaitsVerses(shown, languages, lang)).toBe(expected);
  });

  it('is never waited for from an older server, which does not say that there are Bibles', () => {
    expect(awaitsVerses(bible(), { original: 'sv', translated: ['en'] }, 'en')).toBe(false);
  });
});
