// The question before an item leaves its presentation, the same from its menu, the Delete key, a phone's sheet and an
// event's Program: Ta bort, never Radera, and where what it shows is kept.
import { imageItemIds, type PresentationItem, type Song } from '@gp/core';
import { t } from '../i18n.ts';
import type { AskOptions } from '../ui/Dialog.tsx';

/** Where what the item shows is kept; '' for a heading and a Bible text, and for a song no longer in Sånger. */
function keptIn(item: PresentationItem, songs: ReadonlyMap<string, Song>): string {
  if (item.type === 'song') return songs.get(item.sourceId)?.deletedAt === null ? t('presentation.keptSong') : '';
  if (item.type === 'image') return imageItemIds(item).length > 1 ? t('presentation.keptImages') : t('presentation.keptImage');
  if (item.type === 'audio') return t('presentation.keptAudio');
  if (item.type === 'video') return t('presentation.keptVideo');
  if (item.type === 'custom') return t('presentation.keptSlideshow');
  return '';
}

export function removeItemAsk(item: PresentationItem, songs: ReadonlyMap<string, Song>): AskOptions {
  const text = [t('presentation.removeConfirm', { title: item.title }), keptIn(item, songs)].filter(Boolean).join(' ');
  return { title: t('common.remove'), text, bold: item.title, confirm: t('common.remove'), compact: true };
}
