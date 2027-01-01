// The question before an item leaves its presentation (live/removeItem.ts): Ta bort, and where what it shows is kept.
import type { PresentationItem, Song } from '@gp/core';
import { describe, expect, it } from 'vitest';
import { t, type TextKey } from '../src/i18n.ts';
import { removeItemAsk } from '../src/live/removeItem.ts';

const item = (over: Partial<PresentationItem> = {}) => ({ id: 'i1', type: 'song', sourceId: 's1', title: 'Morgonsång', content: null, ...over }) as PresentationItem;
const songs = (deletedAt: number | null = null) => new Map([['s1', { id: 's1', deletedAt } as Song]]);
const question = t('presentation.removeConfirm', { title: 'Morgonsång' });

describe('removeItemAsk', () => {
  it('is titled and confirmed Ta bort, as nothing goes to the trash', () => {
    const ask = removeItemAsk(item(), songs());

    expect([ask.title, ask.confirm]).toEqual([t('common.remove'), t('common.remove')]);
  });

  it('says a song stays in Sånger', () => {
    expect(removeItemAsk(item(), songs()).text).toBe(`${question} ${t('presentation.keptSong')}`);
  });

  it('promises nothing of a song in the trash', () => {
    expect(removeItemAsk(item(), songs(1)).text).toBe(question);
  });

  it.each<[PresentationItem['type'], TextKey]>([
    ['image', 'presentation.keptImage'],
    ['audio', 'presentation.keptAudio'],
    ['video', 'presentation.keptVideo'],
    ['custom', 'presentation.keptSlideshow'],
  ])('says where the file of an item of kind %s stays', (type, kept) => {
    expect(removeItemAsk(item({ type }), songs()).text).toBe(`${question} ${t(kept)}`);
  });

  it('speaks of several images for an item that shows several', () => {
    const several = item({ type: 'image', content: JSON.stringify({ images: ['a', 'b'] }) });

    expect(removeItemAsk(several, songs()).text).toBe(`${question} ${t('presentation.keptImages')}`);
  });

  it.each<PresentationItem['type']>(['bible', 'header'])('only asks for an item of kind %s, which is kept nowhere else', (type) => {
    expect(removeItemAsk(item({ type }), songs()).text).toBe(question);
  });
});
