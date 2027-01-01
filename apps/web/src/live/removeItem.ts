// The question before items leave their presentation, the same from an item's menu, the Delete key, Markera, a phone's
// sheet and an event's Program: Ta bort, never Radera, and where what they show is kept. What is in the trash, or gone
// from it too, is not kept: the question then promises nothing.
import { imageItemIds, type PresentationItem, type Song } from '@gp/core';
import { listCustomSlides } from '../db/customSlides.ts';
import { listImages } from '../db/images.ts';
import { listAudios, listVideos } from '../db/queries.ts';
import type { ReadDb } from '../db/share.ts';
import { t } from '../i18n.ts';
import type { AskOptions } from '../ui/Dialog.tsx';

/** The libraries but Sånger, whose songs the page has: each lists what it holds, without the trash. */
const LIBRARIES = { image: listImages, audio: listAudios, video: listVideos, custom: listCustomSlides };
type Library = keyof typeof LIBRARIES;

const libraryOf = (item: PresentationItem): Library | null => (item.type in LIBRARIES ? (item.type as Library) : null);

/** Whether all of `ids` are in the library; not when it cannot be read, as the question is asked all the same. */
async function inLibrary(db: ReadDb, library: Library, ids: readonly string[]): Promise<boolean> {
  try {
    const there = new Set((await LIBRARIES[library](db)).map((r) => r.id));
    return ids.every((id) => there.has(id));
  } catch (e) {
    console.error('library not read', e);
    return false;
  }
}

/** Whether what the item shows is in its library. */
async function isKept(db: ReadDb, item: PresentationItem, songs: ReadonlyMap<string, Song>): Promise<boolean> {
  if (item.type === 'song') return songs.get(item.sourceId)?.deletedAt === null;
  const library = libraryOf(item);
  return library !== null && inLibrary(db, library, library === 'image' ? imageItemIds(item) : [item.sourceId]);
}

function keptIn(item: PresentationItem): string {
  if (item.type === 'song') return t('presentation.keptSong');
  if (item.type === 'audio') return t('presentation.keptAudio');
  if (item.type === 'video') return t('presentation.keptVideo');
  if (item.type === 'custom') return t('presentation.keptSlideshow');
  return imageItemIds(item).length > 1 ? t('presentation.keptImages') : t('presentation.keptImage');
}

const askTo = (text: string, kept: string | false, bold?: string): AskOptions => ({ title: t('common.remove'), text: kept ? `${text} ${kept}` : text, bold, confirm: t('common.remove'), compact: true });

/** The question before `items` are removed: one by its name, several by how many. A heading and a Bible text are kept nowhere else. */
export async function removeItemsAsk(db: ReadDb, items: readonly PresentationItem[], songs: ReadonlyMap<string, Song>): Promise<AskOptions> {
  const fromLibraries = items.filter((i) => i.type === 'song' || libraryOf(i));
  const kept = fromLibraries.length > 0 && (await Promise.all(fromLibraries.map((i) => isKept(db, i, songs)))).every(Boolean);
  const [item] = items;
  if (item && items.length === 1) return askTo(t('presentation.removeConfirm', { title: item.title }), kept && keptIn(item), item.title);
  return askTo(t('presentation.removeMany', { n: items.length }), kept && t('presentation.keptMany'));
}

/** The question before the picture `imageId` leaves its picture item. */
export async function removeImageAsk(db: ReadDb, imageId: string): Promise<AskOptions> {
  return askTo(t('presentation.removeImageConfirm'), (await inLibrary(db, 'image', [imageId])) && t('presentation.keptImage'));
}
