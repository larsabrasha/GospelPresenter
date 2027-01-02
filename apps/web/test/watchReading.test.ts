// What a public output's page shows of a slide to one who has chosen a language (watchReading.ts, LIVE-R81, R82, R84).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicSlide } from '@gp/core';
import { awaitsVerses, inOriginal, overlayReadingOf, readingOf, VersesWait } from '../src/watchReading.ts';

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

    expect(read).toMatchObject({ verses: SWEDISH, lang: 'sv', credits: 'Psaltaren 3:2 · SV1917' });
  });

  it.each([
    ["its Bible's, where that is known", 'en', 'uk', 'en', 'ltr'],
    ["its Bible's, which runs from the right", 'ar', 'uk', 'ar', 'rtl'],
    ["the songs', where it is not", undefined, 'uk', 'sv', 'auto'],
  ])('has the original of a Bible text in %s (LIVE-R84)', (_what, lang, guest, expected, dir) => {
    expect(readingOf(bible({ lang }), reads(guest))).toMatchObject({ lang: expected, dir });
  });

  it.each([
    ['in English to one who reads English', 'en', 'Psalms 3:2 · SV1917', 'en'],
    ['in English to one who reads Ukrainian', 'uk', 'Psalms 3:2 · SV1917', 'en'],
    ['in Swedish to one who reads Swedish', 'sv', 'Psaltaren 3:2 · SV1917', 'sv'],
  ])('has the place of an original named %s (LIVE-R84)', (_who, guest, credits, creditsLang) => {
    const places = { sv: 'Psaltaren 3:2 · SV1917', en: 'Psalms 3:2 · SV1917' };

    expect(readingOf(bible({ places }), reads(guest))).toMatchObject({ credits, creditsLang });
  });

  it('has the place as it came, in no language that is said, where the server has not named it (LIVE-R84)', () => {
    const read = readingOf(bible({ lang: 'en' }), reads('uk'));

    expect([read.credits, read.creditsLang]).toEqual(['Psaltaren 3:2 · SV1917', undefined]);
  });

  it("is the original to one who reads the songs' own language, though the song was translated to it before (LIVE-R81)", () => {
    const song = slide({ translations: [{ lang: 'sv', text: 'En gammal text' }] });

    expect(readingOf(song, reads('sv'))).toMatchObject({ text: 'Ljuset vaknar', lang: 'sv' });
  });

  it("is the original to one who reads its Bible's language, though there are verses in it from another (LIVE-R84)", () => {
    const shown = bible({ lang: 'sv', translations: [{ ...inSwedish, text: 'ur en annan bibel' }] });

    expect(readingOf(shown, reads('sv'))).toMatchObject({ text: '2 HERRE, huru många', lang: 'sv' });
  });

  it('is in Swedish for one who reads Swedish, where the Bible on the screen has not said that it is English (LIVE-R84)', () => {
    const shown = bible({ text: '1 LORD', verses: ENGLISH, credits: 'Psaltaren 3:1 · WEB', translations: [inSwedish] });

    expect(readingOf(shown, reads('sv'))).toMatchObject({ text: inSwedish.text, verses: SWEDISH, lang: 'sv', creditsLang: 'sv' });
  });

  it('is in Swedish for one who reads Swedish, where an English Bible is on the screen (LIVE-R84)', () => {
    const shown = bible({ text: '1 LORD', verses: ENGLISH, credits: 'Johannes 3:16 · WEB', lang: 'en', translations: [inSwedish] });

    expect(readingOf(shown, reads('sv'))).toMatchObject({ verses: SWEDISH, lang: 'sv', creditsLang: 'sv' });
  });
});

describe("a slideshow's page and an overlay to one who has chosen a language (LIVE-R85)", () => {
  const MIXED = { lang: 'uk', text: 'Ласкаво просимо!\n18:30\nTa med en vän', originalLines: [1, 2] };
  const page = (over: Partial<PublicSlide> = {}) => slide({ text: 'Välkommen!\n18:30\nTa med en vän', credits: null, ...over });

  it('have a line with no translation in the language it was written in, running as it begins', () => {
    const { lines } = readingOf(page({ translations: [MIXED] }), reads('uk'));

    expect(lines?.map((l) => [l.text, l.lang, l.dir])).toEqual([
      ['Ласкаво просимо!', 'uk', 'ltr'],
      ['18:30', 'uk', 'ltr'],
      ['Ta med en vän', 'sv', 'auto'],
    ]);
  });

  it('have a time alone where the page’s language begins, its figures from the left', () => {
    const { lines } = readingOf(page({ translations: [{ ...MIXED, lang: 'ar' }] }), reads('ar'));

    expect(lines?.[1]).toEqual({ text: '18:30', lang: 'ar', dir: 'rtl', sign: true });
  });

  it('have the overlay in the language, and the original to one it is not translated for', () => {
    const shown = page({ overlay: 'Kaffe efteråt', overlayTranslations: [{ lang: 'uk', text: 'Кава' }] });

    expect([overlayReadingOf(shown, reads('uk')), overlayReadingOf(shown, reads('en'))]).toEqual([
      { text: 'Кава', lang: 'uk', dir: 'ltr' },
      { text: 'Kaffe efteråt', lang: 'sv', dir: 'auto' },
    ]);
  });

  const WHOLE = { lang: 'uk', text: 'Ласкаво просимо!' };
  const SIGNS = { lang: 'uk', text: '18:30', originalLines: [0] };
  const over = (overlayTranslations?: PublicSlide['overlayTranslations']) => ({ overlay: 'Kaffe efteråt', overlayTranslations });
  it.each([
    ['nothing of a page all translated', { translations: [WHOLE] }, 'uk', null],
    ['some of a page with a line in the original', { translations: [MIXED] }, 'uk', 'partly'],
    ['nothing of a page with a time alone', { translations: [SIGNS] }, 'uk', null],
    ['all of a page with no translation', {}, 'uk', 'original'],
    ['some, where only the overlay has none', { translations: [WHOLE], ...over([]) }, 'uk', 'partly'],
    ['some, where only the overlay has one', over([WHOLE]), 'uk', 'partly'],
    ['some, where the overlay has one in part', { translations: [WHOLE], ...over([MIXED]) }, 'uk', 'partly'],
    ['nothing, where both have one', { translations: [WHOLE], ...over([WHOLE]) }, 'uk', null],
    ['all, where neither has one', over([]), 'uk', 'original'],
    ['nothing it can say of an overlay from an app that does not tell', { translations: [WHOLE], ...over() }, 'uk', null],
    ['all of an overlay on its own', { text: '', ...over([]) }, 'uk', 'original'],
    ['all of what is over a picture', { kind: 'media', text: 'osedd', ...over([]) }, 'uk', 'original'],
    ['nothing to one who reads the original', over([]), 'sv', null],
    ['some, where a Bible text has the language and the overlay not', { kind: 'bible', lang: 'sv', verses: SWEDISH, translations: [{ ...IN_ENGLISH, lang: 'uk' }], ...over([]) }, 'uk', 'partly'],
    ['all, where a Bible text not in the language has its verses and no text beside them', { kind: 'bible', text: '', verses: SWEDISH }, 'uk', 'original'],
  ] as const)('say that the original is %s', (_what, shown, lang, expected) => {
    expect(inOriginal(page(shown as unknown as Partial<PublicSlide>), reads(lang))).toBe(expected);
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
    ["one who has them, from a Bible whose language is not known", bible({ translations: [IN_ENGLISH] }), 'en', false],
    ['one who is told that there are none, from such a Bible', bible({ translations: [] }), 'en', false],
    ['one who is sent a song', slide({}), 'en', false],
  ])('is waited for by %s: %#', (_who, shown, lang, expected) => {
    expect(awaitsVerses(shown, languages, lang)).toBe(expected);
  });

  it('is never waited for from an older server, which does not say that there are Bibles', () => {
    expect(awaitsVerses(bible(), { original: 'sv', translated: ['en'] }, 'en')).toBe(false);
  });
});

describe('the wait for a Bible slide’s verses (LIVE-R84)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A wait, and what it has shown. */
  function setup() {
    const shown: string[] = [];
    return { shown, wait: new VersesWait<string>((s) => shown.push(s)) };
  }

  it('is over after 150 ms, not before', () => {
    const { shown, wait } = setup();

    wait.waitsFor('a');
    vi.advanceTimersByTime(149);
    const before = [...shown];
    vi.advanceTimersByTime(1);

    expect([before, shown]).toEqual([[], ['a']]);
  });

  it('is counted from the first slide that waits, and shows the newest', () => {
    const { shown, wait } = setup();

    wait.waitsFor('a');
    vi.advanceTimersByTime(100);
    wait.waitsFor('b');
    vi.advanceTimersByTime(50);

    expect(shown).toEqual(['b']);
  });

  it('shows nothing when it is stopped, as the verses have come', () => {
    const { shown, wait } = setup();

    wait.waitsFor('a');
    wait.stop();
    vi.advanceTimersByTime(1000);

    expect(shown).toEqual([]);
  });

  it('is as long again for a slide that comes after it is over', () => {
    const { shown, wait } = setup();
    wait.waitsFor('a');
    vi.advanceTimersByTime(150);

    wait.waitsFor('b');
    vi.advanceTimersByTime(149);
    const before = [...shown];
    vi.advanceTimersByTime(1);

    expect([before, shown]).toEqual([['a'], ['a', 'b']]);
  });
});
