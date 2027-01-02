import { describe, expect, it } from 'vitest';
import type { SongVersion } from '@gp/core';
import { hasGoneText, restoreQuestion, versionDay, versionSlides, versionTime } from '../src/pages/songHistory.ts';

const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min).getTime();

describe('when a version is from', () => {
  const now = at(2026, 10, 31, 15, 0);

  it('says Idag and the time for a version from today', () => {
    expect(versionTime(at(2026, 10, 31, 0, 5), now)).toBe('Idag 00:05');
  });

  it('says Igår and the time for a version from yesterday', () => {
    expect(versionTime(at(2026, 10, 30, 23, 59), now)).toBe('Igår 23:59');
  });

  it('gives the date and the time for an older version', () => {
    expect(versionTime(at(2026, 10, 29, 9, 30), now)).toMatch(/^29 okt\.? 2026 09:30$/);
  });
});

describe("the heading of a version's day", () => {
  const now = at(2026, 10, 31, 15, 0);

  it('says Idag for a version from today', () => {
    expect(versionDay(at(2026, 10, 31, 0, 5), now)).toBe('Idag');
  });

  it('says Igår for a version from yesterday', () => {
    expect(versionDay(at(2026, 10, 30, 23, 59), now)).toBe('Igår');
  });

  it('gives the date for an older version', () => {
    expect(versionDay(at(2026, 10, 29, 9, 30), now)).toMatch(/^29 okt\.? 2026$/);
  });
});

const version = (data: unknown): SongVersion => ({ id: 'V', songId: 'S', userId: 'u', createdAt: 0, name: 'Ett', data: JSON.stringify(data) });

describe('the question before a version is restored (SONG-R68)', () => {
  const PLAIN = 'Vill du återställa sången till versionen från Idag 14:05? Den nuvarande versionen sparas i historiken.';
  const song = { name: 'Ett', author: null, publisher: null, year: null, ccli: null, parts: [], arrangements: [] };
  const uk = { partId: 'P1', lang: 'uk', content: 'Перший', sourceText: null };
  const now = (...langs: string[]) => langs.map((lang) => ({ partId: 'P1', lang }));
  const question = (translations: unknown[] | undefined, here: { partId: string; lang: string }[]) => restoreQuestion(version({ ...song, translations }), here, 'Idag 14:05');

  it('says nothing of translations where there are none', () => {
    expect(question([], [])).toBe(PLAIN);
  });

  it('says nothing of them for a version from before versions had them, as it leaves them be', () => {
    expect(question(undefined, now('uk'))).toBe(PLAIN);
  });

  it.each([
    ['as many', now('uk')],
    ['none', []],
  ])('says that they go back too where the song has %s now', (_what, here) => {
    expect(question([uk], here)).toContain('Översättningarna går också tillbaka. Den nuvarande');
  });

  it.each([
    ['another language', [uk], now('uk', 'am')],
    ['its first ones', [], now('uk')],
  ])('says that those added since go where the song has got %s', (_what, then, here) => {
    expect(question(then, here)).toContain('de som har tillkommit sedan dess tas bort');
  });
});

describe('whether a version has a text to a removed part (SONG-R24)', () => {
  const part = { id: 'P1', labelId: null, labelText: 'Chorus', labelColor: null, content: 'Ro hem' };
  const withParts = (...parts: unknown[]) => version({ name: 'Ett', author: null, publisher: null, year: null, ccli: null, parts, arrangements: [] });

  it('is so where one of its parts was gone when its text came', () => {
    expect(hasGoneText(withParts(part, { ...part, id: 'P2', gone: { index: 1, device: 'd' } }))).toBe(true);
  });

  it('is not so for a version of the song as it was', () => {
    expect(hasGoneText(withParts(part))).toBe(false);
  });

  it('is not so for a version that cannot be read, so that the list still shows', () => {
    expect(hasGoneText({ ...withParts(part), data: '{' })).toBe(false);
  });
});

describe("a version's slides", () => {
  const snapshot = {
    name: 'Ett',
    author: 'A',
    publisher: null,
    year: null,
    ccli: null,
    parts: [
      { id: 'P1', labelId: 'label:verse', labelText: 'Verse', labelColor: '#123456', content: 'Första' },
      { id: 'P2', labelId: null, labelText: null, labelColor: null, content: 'Andra' },
    ],
    arrangements: [],
  };

  it('is one song slide per part, in order, with the label as it was then', () => {
    const { slides } = versionSlides(version(snapshot));

    expect(slides.map((s) => [s.key, s.kind, s.text, s.label])).toEqual([
      ['P1', 'song', 'Första', { text: 'Verse', color: '#123456' }],
      ['P2', 'song', 'Andra', null],
    ]);
  });
});
