// The language a visitor reads the songs in (watchLanguage.ts, LIVE-R80): which one it is, and the choice kept on the
// device.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { asksLanguage, directionOf, getWatchLanguage, offeredLanguages, ownName, pickLanguage, setWatchLanguage, wordsIn } from '../src/watchLanguage.ts';

const LANGUAGES = { original: 'sv', translated: ['uk', 'am', 'en', 'nb'] };
const store = new Map<string, string>();

describe('the language of a public output', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });

  it("is offered as the songs' own first, then the others in their order", () => {
    expect(offeredLanguages(LANGUAGES)).toEqual(['sv', 'uk', 'am', 'en', 'nb']);
  });

  it.each([
    ['the one chosen on the device', 'am', ['uk-UA'], { lang: 'am', from: 'choice' }],
    ['the original, chosen', 'sv', ['uk-UA'], { lang: 'sv', from: 'choice' }],
    ["the browser's, its region aside", null, ['uk-UA', 'en'], { lang: 'uk', from: 'browser' }],
    ["the first of the browser's that there is", null, ['pl', 'am-ET', 'uk'], { lang: 'am', from: 'browser' }],
    ["the browser's, when the one chosen is not here", 'fi', ['uk'], { lang: 'uk', from: 'browser' }],
    ['the original, where there is none of them', null, ['pl', 'de-DE'], { lang: 'sv', from: 'none' }],
    ['the original, where the browser says nothing it can read', null, ['', '!'], { lang: 'sv', from: 'none' }],
    ['Norwegian under its older code', null, ['no'], { lang: 'nb', from: 'browser' }],
    ['Nynorsk, which there is none of', null, ['nn-NO'], { lang: 'nb', from: 'browser' }],
  ])('is %s', (_what, chosen, browser, expected) => {
    expect(pickLanguage(LANGUAGES, chosen, browser)).toEqual(expected);
  });

  it.each([
    ["stands open for one whose phone is in another's language", null, ['uk-UA'], true],
    ['stands open for one whose language is not there', null, ['pl'], true],
    ["is closed for one whose phone is in the songs' own", null, ['sv-SE', 'uk'], false],
    ["is closed where the first the phone has of them is the songs' own", null, ['pl', 'sv'], false],
    ['is closed for one who has chosen', 'uk', ['pl'], false],
    ['stands open where the one chosen is not here', 'fi', ['uk'], true],
  ])('has a list that %s', (_what, chosen, browser, open) => {
    expect(asksLanguage(LANGUAGES, pickLanguage(LANGUAGES, chosen, browser))).toBe(open);
  });

  it("has a list that is closed for an English phone where the songs are English, and open for a Swedish one", () => {
    const english = { original: 'en', translated: ['sv'] };

    expect([['en-GB'], ['sv-SE']].map((browser) => asksLanguage(english, pickLanguage(english, null, browser)))).toEqual([false, true]);
  });

  it.each([
    ['Swedish to one who reads Swedish', { lang: 'sv', from: 'choice' }, 'en', 'sv'],
    ['English in any other language', { lang: 'uk', from: 'browser' }, 'sv', 'en'],
    ["the browser's own where its language is not offered", { lang: 'sv', from: 'none' }, 'en', 'en'],
  ] as const)('has the page’s words in %s', (_what, picked, page, expected) => {
    expect(wordsIn(picked, page)).toBe(expected);
  });

  it('is named in itself, and by its code where this page does not know it', () => {
    expect(['uk', 'am', 'xx'].map(ownName)).toEqual(['Українська', 'አማርኛ', 'xx']);
  });

  it('is read from the right in Arabic and from the left in Ukrainian', () => {
    expect(['ar', 'uk'].map(directionOf)).toEqual(['rtl', 'ltr']);
  });

  it('is the chosen one the next time', () => {
    setWatchLanguage('uk');

    expect(getWatchLanguage()).toBe('uk');
  });

  it('is chosen without an error where the storage refuses, and is not there the next time', () => {
    const refuse = () => {
      throw new DOMException('refused', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });

    expect(() => setWatchLanguage('uk')).not.toThrow();
    expect(getWatchLanguage()).toBeNull();
  });
});
