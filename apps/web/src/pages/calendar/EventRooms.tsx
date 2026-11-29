import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { WarningIcon } from '../../ui/icons.tsx';
import { CALENDAR_READS, roomClashes, rooms, whenText, type EventPage } from './data.ts';

/** When a change is made, as the mutators take it. */
const stamp = () => Date.now();

/** A room's chip: blue while the event takes it. */
const CHIP = 'h-8 touch:h-9 px-3 rounded-full text-sm cursor-pointer';

/**
 * An event's rooms (docs/planning.md, "Rooms"; Lars, 2026-11-29): the church's rooms as chips in a row of the form, one
 * tap taking or letting go of one, and under them, in amber, each other event that takes one of them while this one
 * does ("Lillsalen är bokad 11–12 av Fika"): a warning, saved all the same. Nothing while the church has no rooms.
 */
export function EventRooms({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const all = useDataReading(rooms, [], CALENDAR_READS);
  const clashes = useDataReading((d) => (page.isTemplate ? Promise.resolve([]) : roomClashes(d, page.id)), [page.id], CALENDAR_READS);
  if (!all?.length) return null;
  const taken = new Set(page.rooms.map((r) => r.id));
  const toggle = (id: string) => {
    const next = taken.has(id) ? [...taken].filter((x) => x !== id) : [...taken, id];
    void trySave(db.mutate('setEventRooms', { eventId: page.id, roomIds: next, at: stamp() }));
  };
  return (
    <div className="px-4 py-2.5 space-y-2" data-testid="event-rooms">
      <span className="block text-xs text-stone-500 dark:text-stone-400">{t('event.rooms')}</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('event.rooms')}>
        {all.map((r) => (
          <AppButton
            key={r.id}
            variant="plain"
            aria-pressed={taken.has(r.id)}
            onClick={() => toggle(r.id)}
            className={`${CHIP} ${taken.has(r.id) ? 'bg-sky-500 text-white' : 'bg-raised dark:bg-raised-2 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/15'}`}
          >
            {r.name}
          </AppButton>
        ))}
      </div>
      {clashes?.map((c) => (
        <p key={`${c.room}-${c.eventId}`} role="status" className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300">
          <WarningIcon className="size-4 shrink-0 mt-0.5" />
          {t('event.roomClash', { room: c.room, when: whenText(c), title: c.title || t('calendar.untitled') })}
        </p>
      ))}
    </div>
  );
}
