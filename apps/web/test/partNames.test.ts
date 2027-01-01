import { describe, expect, it } from 'vitest';
import { partNames } from '../src/pages/song-translations/partNames.ts';

describe("the names of a song's parts", () => {
  it.each([
    ['the labels, where each is there once', ['Verse 1', 'Chorus'], ['Verse 1', 'Chorus']],
    ['the place of a part without a label', ['Verse 1', undefined], ['Verse 1', 'Del 2']],
    ['the place too, where a label is there twice', ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'], ['Verse 1', 'Chorus (del 2)', 'Verse 2', 'Chorus (del 4)']],
  ])('are %s', (_what, labels, expected) => {
    expect(partNames(labels)).toEqual(expected);
  });
});
