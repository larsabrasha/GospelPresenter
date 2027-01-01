import type { RefusedChange } from '@gp/core';
import { t } from '../i18n.ts';

// What is said of texts written for a part of a song that was gone when they reached the server (spec 02 SONG-R24).

/** The texts of one song that were not saved, as the yellow line says it. */
export interface LostText {
  /** The refused changes it tells of. */
  ids: number[];
  songId: string;
  /** Whether the song's history has them. */
  kept: boolean;
  text: string;
}

/** A part's name with its place, as a song may have two Chorus: "Chorus (del 2)", or "Del 2" without a label. */
const partName = (labelText: string | null, index: number) => (labelText ? t('translation.partAt', { name: labelText, n: index + 1 }) : t('translation.part', { n: index + 1 }));

/** One for each song and reason: a field saves as it is typed in, so a device that was offline has many refusals of one text. */
export function lostTexts(refused: readonly RefusedChange[]): LostText[] {
  const groups = new Map<string, { error: string; ids: number[]; songId: string; song: string; parts: Map<string, string> }>();
  for (const { id, error, of } of refused) {
    if (!of) continue;
    const key = `${error} ${of.songId}`;
    const group = groups.get(key) ?? { error, ids: [], songId: of.songId, song: of.songName, parts: new Map<string, string>() };
    group.ids.push(id);
    group.parts.set(of.partId, partName(of.labelText, of.index));
    groups.set(key, group);
  }
  return [...groups.values()].map(({ error, ids, songId, song, parts }) => {
    const named = { song, parts: [...parts.values()].join(', ') };
    if (error === 'not-found') return { ids, songId, kept: false, text: t('lost.songGone', { song }) };
    if (error !== 'part-gone') return { ids, songId, kept: false, text: t('lost.notSaved', named) };
    return { ids, songId, kept: true, text: t(parts.size > 1 ? 'lost.partsGone' : 'lost.partGone', named) };
  });
}
