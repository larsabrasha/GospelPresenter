import { useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { FIELD_LABEL, GROUP_ROW } from '../../ui/Group.tsx';
import { CheckIcon, ChevronRightIcon, WarningIcon } from '../../ui/icons.tsx';
import { GROUP, Sheet, SHEET_ROW } from '../../ui/Sheet.tsx';
import { CALENDAR_READS, roomClashes, rooms, whenText, type EventPage } from './data.ts';

/** When a change is made, as the mutators take it. */
const stamp = () => Date.now();

/** The church's rooms, read once for the row and the sheet. */
function useRooms() {
  return useDataReading(rooms, [], CALENDAR_READS);
}

/**
 * An event's rooms (docs/planning.md, "Rooms"), as Apple's Calendar has its Plats and Reminders its lists (Lars,
 * 2026-11-29: chips looked chosen whether they were or not): a row of the form, "Lokaler" and the rooms taken (or
 * Ingen) and ›, which opens a sheet of the church's rooms (RoomTicks). Under the row the clashes (RoomClashes).
 * Nothing while the church has no rooms. In the presentation's info sheet; the event's page has them in its place
 * chip's sheet (EventHeader).
 */
export function EventRooms({ page }: { page: EventPage }) {
  const all = useRooms();
  const [choosing, setChoosing] = useState(false);
  if (!all?.length) return null;
  return (
    <div data-testid="event-rooms">
      <AppButton variant="plain" aria-haspopup="dialog" onClick={() => setChoosing(true)} className={`${GROUP_ROW} w-full text-left cursor-pointer`}>
        <span className={`shrink-0 ${FIELD_LABEL}`}>{t('event.rooms')}</span>
        <span className="flex items-center gap-1 min-w-0">
          <span className={`truncate ${page.rooms.length ? '' : FIELD_LABEL}`}>{page.rooms.length ? page.rooms.map((r) => r.name).join(', ') : t('event.noRooms')}</span>
          <ChevronRightIcon className="size-4 shrink-0 text-stone-400 dark:text-stone-500" />
        </span>
      </AppButton>
      <RoomClashes page={page} className="px-4 pb-2.5" />
      {choosing && (
        <Sheet title={t('event.rooms')} onClose={() => setChoosing(false)}>
          <RoomTicks page={page} />
        </Sheet>
      )}
    </div>
  );
}

/** The church's rooms, a tick on each the event takes, a tap taking or letting go of one. Nothing while it has none. */
export function RoomTicks({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const all = useRooms();
  if (!all?.length) return null;
  const taken = new Set(page.rooms.map((r) => r.id));
  const toggle = (id: string) => {
    const next = taken.has(id) ? [...taken].filter((x) => x !== id) : [...taken, id];
    void trySave(db.mutate('setEventRooms', { eventId: page.id, roomIds: next, at: stamp() }));
  };
  return (
    <ul className={GROUP} aria-label={t('event.rooms')}>
      {all.map((r) => (
        <li key={r.id}>
          <AppButton variant="plain" role="menuitemcheckbox" aria-checked={taken.has(r.id)} onClick={() => toggle(r.id)} className={`w-full ${SHEET_ROW} px-4 flex items-center justify-between gap-3 text-left cursor-pointer`}>
            <span className="truncate">{r.name}</span>
            {taken.has(r.id) && <CheckIcon className="size-5 shrink-0 text-sky-500" />}
          </AppButton>
        </li>
      ))}
    </ul>
  );
}

/**
 * In amber, each other event that takes one of the event's rooms while it does ("Lillsalen är bokad 11–12 av Fika"):
 * a warning, saved all the same. A template has none.
 */
export function RoomClashes({ page, className }: { page: EventPage; className?: string }) {
  const clashes = useDataReading((d) => (page.isTemplate ? Promise.resolve([]) : roomClashes(d, page.id)), [page.id], CALENDAR_READS);
  return clashes?.map((c) => (
    <p key={`${c.room}-${c.eventId}`} role="status" className={`flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300 ${className ?? ''}`}>
      <WarningIcon className="size-4 shrink-0 mt-0.5" />
      {t('event.roomClash', { room: c.room, when: whenText(c), title: c.title || t('calendar.untitled') })}
    </p>
  ));
}
