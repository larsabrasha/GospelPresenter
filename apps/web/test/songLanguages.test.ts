import { LANGUAGES } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { findLanguages } from '../src/pages/song-translations/languages.ts';

const codes = (query: string) => findLanguages(query).map((l) => l.code);

describe('the languages to add (SONG-R71)', () => {
  it('are all there without a search, by their Swedish names, å, ä and ö last', () => {
    const names = findLanguages(' ').map((l) => l.sv);

    expect(names).toHaveLength(LANGUAGES.length);
    expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, 'sv')));
  });

  it.each([
    ['its Swedish name, whatever the case', 'UKRAIN', ['uk']],
    ['its English name', 'dutch', ['nl']],
    ['its own name', 'العر', ['ar']],
    ['a word within its name', 'sorani', ['ckb']],
  ])('are found by %s', (_what, query, expected) => {
    expect(codes(query)).toEqual(expected);
  });

  it('are none where no name has what is sought', () => {
    expect(codes('klingon')).toEqual([]);
  });
});
