// The question before items leave their presentation (live/removeItem.ts): Ta bort, and where what they show is kept.
import type { PresentationItem, Song } from '@gp/core';
import { describe, expect, it, vi } from 'vitest';
import type { ReadDb } from '../src/db/share.ts';
import { t, type TextKey } from '../src/i18n.ts';
import { removeImageAsk, removeItemsAsk } from '../src/live/removeItem.ts';

const item = (over: Partial<PresentationItem> = {}) => ({ id: 'i1', type: 'song', sourceId: 's1', title: 'Morgonsång', content: null, ...over }) as PresentationItem;
const songs = (deletedAt: number | null = null) => new Map([['s1', { id: 's1', deletedAt } as Song]]);
/** A database whose libraries each list `ids`, as they do without what is in the trash. */
const library = (...ids: string[]) => ({ view: async () => ids.map((id) => ({ id })) }) as unknown as ReadDb;
const pictures = (...images: string[]) => item({ type: 'image', sourceId: images[0], content: JSON.stringify({ images }) });
const question = t('presentation.removeConfirm', { title: 'Morgonsång' });

const KINDS: [PresentationItem['type'], TextKey][] = [
  ['image', 'presentation.keptImage'],
  ['audio', 'presentation.keptAudio'],
  ['video', 'presentation.keptVideo'],
  ['custom', 'presentation.keptSlideshow'],
];

describe('removeItemsAsk, for one item', () => {
  it('is titled and confirmed Ta bort, as nothing goes to the trash', async () => {
    const ask = await removeItemsAsk(library(), [item()], songs());

    expect([ask.title, ask.confirm]).toEqual([t('common.remove'), t('common.remove')]);
  });

  it('says a song stays in Sånger', async () => {
    expect((await removeItemsAsk(library(), [item()], songs())).text).toBe(`${question} ${t('presentation.keptSong')}`);
  });

  it('promises nothing of a song in the trash', async () => {
    expect((await removeItemsAsk(library(), [item()], songs(1))).text).toBe(question);
  });

  it.each(KINDS)('says where the file of an item of kind %s stays', async (type, kept) => {
    expect((await removeItemsAsk(library('f1'), [item({ type, sourceId: 'f1' })], songs())).text).toBe(`${question} ${t(kept)}`);
  });

  it.each(KINDS)('promises nothing of an item of kind %s whose file is in the trash', async (type) => {
    expect((await removeItemsAsk(library('another'), [item({ type, sourceId: 'f1' })], songs())).text).toBe(question);
  });

  it('speaks of several images for an item that shows several', async () => {
    expect((await removeItemsAsk(library('a', 'b'), [pictures('a', 'b')], songs())).text).toBe(`${question} ${t('presentation.keptImages')}`);
  });

  it('promises nothing when one of its images is in the trash', async () => {
    expect((await removeItemsAsk(library('a'), [pictures('a', 'b')], songs())).text).toBe(question);
  });

  it.each<PresentationItem['type']>(['bible', 'header'])('only asks for an item of kind %s, which is kept nowhere else', async (type) => {
    expect((await removeItemsAsk(library('s1'), [item({ type })], songs())).text).toBe(question);
  });

  it('asks all the same when the library cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { view: () => Promise.reject(new Error('closed')) } as unknown as ReadDb;

    expect((await removeItemsAsk(broken, [item({ type: 'image' })], songs())).text).toBe(question);
  });
});

describe('removeItemsAsk, for several', () => {
  const several = t('presentation.removeMany', { n: 2 });

  it('says that songs and files stay', async () => {
    expect((await removeItemsAsk(library(), [item(), item({ type: 'header' })], songs())).text).toBe(`${several} ${t('presentation.keptMany')}`);
  });

  it('only asks for headings and Bible texts', async () => {
    expect((await removeItemsAsk(library(), [item({ type: 'header' }), item({ type: 'bible' })], songs())).text).toBe(several);
  });

  it('promises nothing when one of them is in the trash', async () => {
    expect((await removeItemsAsk(library(), [item(), item({ type: 'audio', sourceId: 'f1' })], songs())).text).toBe(several);
  });
});

describe('removeImageAsk', () => {
  it('says the picture stays in Bilder', async () => {
    expect((await removeImageAsk(library('a'), 'a')).text).toBe(`${t('presentation.removeImageConfirm')} ${t('presentation.keptImage')}`);
  });

  it('promises nothing of a picture in the trash', async () => {
    expect((await removeImageAsk(library(), 'a')).text).toBe(t('presentation.removeImageConfirm'));
  });
});
