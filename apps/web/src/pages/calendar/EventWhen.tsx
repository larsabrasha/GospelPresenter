import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { FIELD_LABEL, GROUP_ROW, PopUp, SwitchRow } from '../../ui/Group.tsx';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { WEEKDAYS, weekdayName } from '../templates.ts';
import type { EventPage } from './data.ts';

/** Writes a change to the event `id`, as its form's fields do. */
export function useEventSave(id: string) {
  const db = useDb();
  const trySave = useTrySave();
  return (args: Record<string, unknown>) => trySave(db.mutate('updateEvent', { id, ...args, at: Date.now() }));
}

/**
 * When the event is: Hela dagen, then Börjar and Slutar, each its date and time side by side, as Apple's Calendar
 * (Lars, 2026-11-28). In the presentation's info sheet a part of the form; on the event's page the sheet its time
 * chip opens (EventHeader). A template all day has neither: no date and no time. A template has its Veckodag first,
 * as a presentation template has, Ingen or a day from Monday (Lars, 2026-12-07): Ny händelse's date starts on its next one.
 */
export function EventWhenRows({ page }: { page: EventPage }) {
  const save = useEventSave(page.id);
  const allDay = !page.time;
  return (
    <>
      {page.isTemplate && (
        <div className={GROUP_ROW}>
          <span className={FIELD_LABEL}>{t('event.weekday')}</span>
          <PopUp aria-label={t('event.weekday')} value={page.weekday ?? ''} onChange={(e) => void save({ weekday: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">{t('event.noWeekday')}</option>
            {WEEKDAYS.map((d) => (
              <option key={d} value={d}>
                {weekdayName(d)}
              </option>
            ))}
          </PopUp>
        </div>
      )}
      {/* Hela dagen, as iOS's Calendar: an event has times or is all day; no time is all day (Lars, 2026-11-28). Turned
          off, it takes 11–12 to change, as iOS gives a new event an hour. */}
      <SwitchRow quiet title={t('event.allDay')} checked={allDay} onChange={(on) => void save(on ? { time: null, endTime: null } : { time: '11:00', endTime: '12:00' })} />
      {!(page.isTemplate && allDay) && (
        <>
          <div className={GROUP_ROW}>
            <span className={FIELD_LABEL}>{t('event.starts')}</span>
            <span className="flex items-center gap-2">
              {!page.isTemplate && <PickerInput type="date" required aria-label={t('event.date')} value={page.date ?? ''} onValue={(v) => void save({ date: v })} />}
              {!allDay && <PickerInput type="time" aria-label={t('event.time')} value={page.time ?? ''} onValue={(v) => void save({ time: v || null })} />}
            </span>
          </div>
          <div className={GROUP_ROW}>
            <span className={FIELD_LABEL}>{t('event.ends')}</span>
            <span className="flex items-center gap-2">
              {/* No end date ends on the start's day, shown faint; an empty field would show today's (Lars, 2026-12-02). */}
              {!page.isTemplate && (
                <PickerInput type="date" aria-label={t('event.endDate')} muted={!page.endDate} value={page.endDate ?? page.date ?? ''} onValue={(v) => void save({ endDate: v || null })} />
              )}
              {!allDay && <PickerInput type="time" aria-label={t('event.endTime')} value={page.endTime ?? ''} onValue={(v) => void save({ endTime: v || null })} />}
            </span>
          </div>
        </>
      )}
    </>
  );
}
