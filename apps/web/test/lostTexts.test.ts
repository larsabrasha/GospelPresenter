import type { RefusedChange } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { lostTexts } from '../src/ui/lostTexts.ts';

/** A refused text for part `partId` of "Båten", the change's id `id`. */
const refused = (id: number, partId: string, of: Partial<NonNullable<RefusedChange['of']>> = {}, error = 'part-gone'): RefusedChange => ({
  id,
  error,
  of: { songId: 'S', songName: 'Båten', labelText: 'Chorus', index: 1, partId, ...of },
});

describe('what is said of texts that were not saved (SONG-R24)', () => {
  it('names the song and the part, and that the text is in the history', () => {
    const said = lostTexts([refused(1, 'P2')]);

    expect(said).toEqual([
      { ids: [1], songId: 'S', kept: true, text: 'Texten du skrev i Chorus (del 2) i ”Båten” sparades inte, för delen är borttagen. Texten finns i sångens historik.' },
    ]);
  });

  it('is one line for many changes of the same part', () => {
    const said = lostTexts([1, 2, 3].map((id) => refused(id, 'P2')));

    expect(said.map((x) => x.ids)).toEqual([[1, 2, 3]]);
  });

  it('is one line for several parts of a song, each named once', () => {
    const said = lostTexts([refused(1, 'P2'), refused(2, 'P3', { labelText: null, index: 2 }), refused(3, 'P2')]);

    expect(said.map((x) => x.text)).toEqual(['Texten du skrev i ”Båten” sparades inte, för delarna är borttagna: Chorus (del 2), Del 3. Texten finns i sångens historik.']);
  });

  it('is a line for each song', () => {
    const said = lostTexts([refused(1, 'P2'), refused(2, 'Q1', { songId: 'T', songName: 'Bron' })]);

    expect(said.map((x) => x.songId)).toEqual(['S', 'T']);
  });

  it.each([
    ['the song is gone', 'not-found', 'Texten du skrev i ”Båten” sparades inte, för sången är borttagen.'],
    ['it was refused for another reason', 'forbidden', 'Texten du skrev i ”Båten” sparades inte: Chorus (del 2).'],
  ])('says nothing of the history when %s', (_what, error, text) => {
    const said = lostTexts([refused(1, 'P2', {}, error)]);

    expect(said).toEqual([{ ids: [1], songId: 'S', kept: false, text }]);
  });

  it('leaves out the other refused changes, which a toast tells of', () => {
    expect(lostTexts([{ id: 1, error: 'limit' }])).toEqual([]);
  });
});
