import { useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { FIELD_LABEL, GROUP_ROW } from '../../ui/Group.tsx';
import { CheckIcon, ChevronRightIcon, WarningIcon } from '../../ui/icons.tsx';
import { GROUP, Sheet } from '../../ui/Sheet.tsx';
import { CALENDAR_READS, roomClashes, rooms, whenText, type EventPage } from './data.ts';

/** When a change is made, as the mutators take it. */
const stamp = () => Date.now();

/**
 * An event's rooms (docs/planning.md, "Rooms"), as Apple's Calendar has its Plats and Reminders its lists (Lars,
 * 2026-11-29: chips looked chosen whether they were or not): a row of the form, "Lokaler" and the rooms taken (or
 * Ingen) and ›, which opens a sheet of the church's rooms, a tick on each taken, a tap taking or letting go of one.
 * Under the row, in amber, each other event that takes one of them while this one does ("Lillsalen är bokad 11–12
 * av Fika"): a warning, saved all the same. Nothing while the church has no rooms.
 */
export function EventRooms({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const all = useDataReading(rooms, [], CALENDAR_READS);
  const clashes = useDataReading((d) => (page.isTemplate ? Promise.resolve([]) : roomClashes(d, page.id)), [page.id], CALENDAR_READS);
  const [choosing, setChoosing] = useState(false);
  if (!all?.length) return null;
  const taken = new Set(page.rooms.map((r) => r.id));
  const toggle = (id: string) => {
    const next = taken.has(id) ? [...taken].filter((x) => x !== id) : [...taken, id];
    void trySave(db.mutate('setEventRooms', { eventId: page.id, roomIds: next, at: stamp() }));
  };
  return (
    <div data-testid="event-rooms">
      <AppButton variant="plain" aria-haspopup="dialog" onClick={() => setChoosing(true)} className={`${GROUP_ROW} w-full text-left cursor-pointer`}>
        <span className={`shrink-0 ${FIELD_LABEL}`}>{t('event.rooms')}</span>
        <span className="flex items-center gap-1 min-w-0">
          <span className={`truncate ${page.rooms.length ? '' : FIELD_LABEL}`}>{page.rooms.length ? page.rooms.map((r) => r.name).join(', ') : t('event.noRooms')}</span>
          <ChevronRightIcon className="size-4 shrink-0 text-stone-400 dark:text-stone-500" />
        </span>
      </AppButton>
      {clashes?.map((c) => (
        <p key={`${c.room}-${c.eventId}`} role="status" className="flex items-start gap-1.5 px-4 pb-2.5 text-sm text-amber-700 dark:text-amber-300">
          <WarningIcon className="size-4 shrink-0 mt-0.5" />
          {t('event.roomClash', { room: c.room, when: whenText(c), title: c.title || t('calendar.untitled') })}
        </p>
      ))}
      {choosing && (
        <Sheet title={t('event.rooms')} onClose={() => setChoosing(false)}>
          <ul className={GROUP} aria-label={t('event.rooms')}>
            {all.map((r) => (
              <li key={r.id}>
                <AppButton variant="plain" role="menuitemcheckbox" aria-checked={taken.has(r.id)} onClick={() => toggle(r.id)} className="w-full min-h-12 px-4 flex items-center justify-between gap-3 text-[17px] text-left cursor-pointer">
                  <span className="truncate">{r.name}</span>
                  {taken.has(r.id) && <CheckIcon className="size-5 shrink-0 text-sky-500" />}
                </AppButton>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}
