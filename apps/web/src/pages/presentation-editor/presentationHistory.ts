import { ORIGINAL_ARRANGEMENT, parsePresentationSnapshot, type Presentation, type PresentationItem, type PresentationSnapshot } from '@gp/core';
import { t } from '../../i18n.ts';
import { fullDate } from '../dashboard.ts';
import { changeList, versionEntries, type Change, type HistoryEntry, type Version } from '../versionHistory.ts';

// What a presentation's history shows (docs/planning.md, "History"; Lars, 2026-12-10): its details, its theme, and its
// running order as short lines, "Lagt till: Härlig är jorden", "Flyttat: Psalm 1"; the list itself versionHistory.ts's.

/** The presentation as it is now, as a version keeps it. */
export function currentSnapshot(p: Presentation, items: readonly PresentationItem[]): PresentationSnapshot {
  const { name, eventDate, time, location, description, themeId } = p;
  const ordered = items.toSorted((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    name,
    eventDate,
    time,
    location,
    description,
    themeId,
    items: ordered.map((i) => ({ id: i.id, type: i.type, title: i.title, sourceId: i.sourceId, arrangementId: i.arrangementId, content: i.content, overlayId: i.overlayId, note: i.note })),
  };
}

/** What a version names by id, by name: a theme (null the organisation's default), a song's arrangement, an overlay. */
export interface Names {
  theme: (id: string | null) => string;
  arrangement: (id: string | null) => string;
  overlay: (id: string | null) => string;
}

const when = (s: PresentationSnapshot) => [s.eventDate ? fullDate(s.eventDate, false) : '', s.time ?? ''].filter(Boolean).join(' · ');

/**
 * The items both have that changed their place: those off the longest run that kept its order between the two, so
 * one item dragged down names that one, not each it passed.
 */
export function movedItems(before: readonly string[], after: readonly string[]): string[] {
  const at = new Map(before.map((id, i) => [id, i]));
  const both = after.filter((id) => at.has(id));
  // The longest increasing run of before-places, in the after-order (n² is plenty for a running order).
  const length = both.map(() => 1);
  const prev = both.map(() => -1);
  for (let i = 0; i < both.length; i++)
    for (let j = 0; j < i; j++)
      if (at.get(both[j]!)! < at.get(both[i]!)! && length[j]! + 1 > length[i]!) {
        length[i] = length[j]! + 1;
        prev[i] = j;
      }
  const kept = new Set<string>();
  for (let i = length.indexOf(Math.max(0, ...length)); i >= 0; i = prev[i]!) kept.add(both[i]!);
  return both.filter((id) => !kept.has(id));
}

/**
 * What changed from `before` to `after`: its name, time, place, description and theme, then the running order: the
 * items taken away, each item's name, note, arrangement, overlay and what it shows, the items added, and those moved.
 */
export function changesBetween(before: PresentationSnapshot, after: PresentationSnapshot, names: Names): Change[] {
  const { out, add } = changeList();
  add(t('presentation.name'), before.name, after.name);
  add(t('event.time'), when(before), when(after));
  add(t('event.place'), before.location ?? '', after.location ?? '');
  add(t('presentation.description'), before.description ?? '', after.description ?? '');
  add(t('presentation.theme'), names.theme(before.themeId), names.theme(after.themeId));
  const was = new Map(before.items.map((i) => [i.id, i]));
  const is = new Map(after.items.map((i) => [i.id, i]));
  for (const i of before.items) if (!is.has(i.id)) out.push({ label: t('presentationHistory.removed'), before: i.title, after: '' });
  for (const i of after.items) {
    const old = was.get(i.id);
    if (!old) {
      out.push({ label: t('presentationHistory.added'), before: '', after: i.title });
      continue;
    }
    add(t('presentationHistory.renamed'), old.title, i.title);
    add(t('presentationHistory.note', { title: i.title }), old.note ?? '', i.note ?? '');
    add(t('presentationHistory.arrangement', { title: i.title }), names.arrangement(old.arrangementId), names.arrangement(i.arrangementId));
    add(t('presentationHistory.overlay', { title: i.title }), names.overlay(old.overlayId), names.overlay(i.overlayId));
    if (old.sourceId !== i.sourceId || old.content !== i.content) out.push({ label: t('presentationHistory.changed'), before: '', after: i.title });
  }
  const order = (s: PresentationSnapshot) => s.items.map((i) => i.id);
  for (const id of movedItems(order(before), order(after))) out.push({ label: t('presentationHistory.moved'), before: '', after: is.get(id)!.title });
  return out;
}

/** The presentation's list (versionEntries): the presentation as it is now, then each version kept. */
export function historyEntries(current: PresentationSnapshot, versions: readonly Version[], names: Names): HistoryEntry[] {
  return versionEntries(current, versions, parsePresentationSnapshot, (before, after) => changesBetween(before, after, names));
}

/** An arrangement's name: Original for the song's own order, none for the song's default. */
export function arrangementName(id: string | null, arrangements: readonly { id: string; name: string | null }[]): string {
  if (!id) return '';
  if (id === ORIGINAL_ARRANGEMENT) return t('song.original');
  const found = arrangements.find((a) => a.id === id);
  return found ? (found.name ?? t('song.arrangement')) : '';
}
