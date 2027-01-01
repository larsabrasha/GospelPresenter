import { describe, expect, it } from 'vitest';
import { pasteFitText } from '../src/pages/song-translations/pasteFit.ts';

describe('a pasted text against the parts of the song (SONG-R70)', () => {
  const parts = ['Verse 1', 'Chorus', 'Del 3'];

  it.each([
    ['as many paragraphs as parts', 3],
    ['nothing pasted yet', 0],
  ])('says nothing with %s', (_what, paragraphs) => {
    expect(pasteFitText(paragraphs, parts)).toBeNull();
  });

  it.each([
    [1, 'Texten har 1 stycke, sången har 3 delar. Chorus och Del 3 ändras inte.'],
    [2, 'Texten har 2 stycken, sången har 3 delar. Del 3 ändras inte.'],
    [4, 'Texten har 4 stycken, sången har 3 delar. Stycke 4 tas inte med.'],
    [6, 'Texten har 6 stycken, sången har 3 delar. Stycke 4, 5 och 6 tas inte med.'],
  ])('names what is left over with %i paragraphs', (paragraphs, expected) => {
    expect(pasteFitText(paragraphs, parts)).toBe(expected);
  });
});
