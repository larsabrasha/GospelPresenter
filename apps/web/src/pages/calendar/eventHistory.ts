import { entryText, parseEventSnapshot, type EventSnapshot, type FieldEntry } from '@gp/core';
import { t } from '../../i18n.ts';
import { changeList, versionEntries, type Change, type HistoryEntry, type Version } from '../versionHistory.ts';
import { whenLine, type EventPage } from './data.ts';

// What an event's history shows (docs/planning.md, "History"), the list itself versionHistory.ts's.

/** The event as it is now, as a version keeps it. */
export function currentSnapshot(page: EventPage): EventSnapshot {
  const { title, date, time, endDate, endTime, place, rooms, description, note, visibility, calendarId, renter, renterContact } = page;
  return { title, date, time, endDate, endTime, place, rooms, description, note, visibility, calendarId, renter, renterContact, fields: page.fields };
}

const entries = (list: readonly FieldEntry[]) => list.map(entryText).join(', ');
const where = (s: EventSnapshot) => [...s.rooms.map((r) => r.name), s.place].filter(Boolean).join(', ');
const visibilityText = (v: string) => (v === 'shown' ? t('event.publicShort') : t('event.internal'));

/**
 * What changed from `before` to `after`, in the order the event's page shows it: its title, time, place, who may see
 * it, its calendar, the description and the note, a rental's renter and contact (`rentals` on), then each field by id,
 * its name and who is in it, and their order. `calendarName` names a calendar by id.
 */
export function changesBetween(before: EventSnapshot, after: EventSnapshot, calendarName: (id: string | null) => string, rentals: boolean): Change[] {
  const { out, add } = changeList();
  add(t('event.title'), before.title, after.title);
  add(t('event.time'), whenLine(before), whenLine(after));
  add(t('event.place'), where(before), where(after));
  add(t('eventHistory.visibility'), visibilityText(before.visibility), visibilityText(after.visibility));
  add(t('event.calendar'), calendarName(before.calendarId), calendarName(after.calendarId));
  add(t('event.description'), before.description ?? '', after.description ?? '');
  add(t('event.note'), before.note ?? '', after.note ?? '');
  if (rentals) {
    add(t('rental.renter'), before.renter ?? '', after.renter ?? '');
    add(t('rental.contact'), before.renterContact ?? '', after.renterContact ?? '');
  }
  const was = new Map(before.fields.map((f) => [f.id, f]));
  const is = new Map(after.fields.map((f) => [f.id, f]));
  for (const f of after.fields) {
    const old = was.get(f.id);
    if (old && old.name !== f.name) add(t('eventHistory.fieldRenamed'), old.name, f.name);
    add(f.name, old ? entries(old.entries) : '', entries(f.entries));
    if (!old && !f.entries.length) out.push({ label: f.name, before: '', after: t('eventHistory.added') });
  }
  for (const f of before.fields) if (!is.has(f.id)) out.push({ label: f.name, before: entries(f.entries) || t('eventHistory.nobody'), after: t('eventHistory.removed') });
  const order = (s: EventSnapshot, keep: Map<string, unknown>) => s.fields.filter((f) => keep.has(f.id)).map((f) => f.id).join();
  if (order(before, is) !== order(after, was)) add(t('eventHistory.order'), before.fields.map((f) => f.name).join(' · '), after.fields.map((f) => f.name).join(' · '));
  return out;
}

/** The event's list (versionEntries): the event as it is now, then each version kept. */
export function historyEntries(current: EventSnapshot, versions: readonly Version[], calendarName: (id: string | null) => string, rentals: boolean): HistoryEntry[] {
  return versionEntries(current, versions, parseEventSnapshot, (before, after) => changesBetween(before, after, calendarName, rentals));
}
