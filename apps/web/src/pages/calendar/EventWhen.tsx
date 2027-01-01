import { endsBeforeStart, keepLength, type EventWhen as When } from '@gp/core';
import { useId, useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { FieldError } from '../../ui/Floating.tsx';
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
 * When the event is: Hela dagen, then Börjar and Slutar (WhenRows). In the presentation's info sheet a part of the
 * form; on the event's page the sheet its time chip opens (EventHeader). A template has its Veckodag first, Ingen or a
 * day from Monday (Lars, 2026-12-07): Ny händelse's date starts on its next one. A change that ends the event before it
 * starts is shown with what is wrong and kept here, not written, until another makes it right (the day after as the
 * end date, for an end after midnight); then both are written.
 */
export function EventWhenRows({ page }: { page: EventPage }) {
  const save = useEventSave(page.id);
  /** What is changed and not in `page`: not written, or written (`saved`) and on its way back. */
  const [pending, setPending] = useState<{ patch: Partial<When>; saved: boolean } | null>(null);
  const [seen, setSeen] = useState(page.updatedAt);
  if (page.updatedAt !== seen) {
    setSeen(page.updatedAt);
    if (pending?.saved) setPending(null);
  }
  const after = (patch: Partial<When>): When => ({ ...page, ...keepLength(page, patch), ...patch });
  const change = (patch: Partial<When>) => {
    const all = { ...pending?.patch, ...patch };
    const wrong = endsBeforeStart(after(all));
    if (pending || wrong) setPending({ patch: all, saved: !wrong });
    if (!wrong) void save(all).then((ok) => ok || setPending(null));
  };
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
      <WhenRows when={pending ? after(pending.patch) : page} template={page.isTemplate} onChange={change} />
    </>
  );
}

/** The hour turning Hela dagen off gives, as iOS gives a new event an hour. */
const AN_HOUR = { time: '11:00', endTime: '12:00' };

/**
 * Hela dagen, then Börjar and Slutar, each its date and time side by side, as Apple's Calendar (Lars, 2026-11-28): the
 * event's Tid and Ny händelse's second step, one and the same (Lars, 2026-12-07). An event has times or is all day; no
 * time is all day. A template has no dates, and all day neither row. `hour`: the times turning Hela dagen off gives.
 * An end before the start is said under Slutar, on both its fields; an end after midnight is the day after.
 */
export function WhenRows({ when, template = false, hour = AN_HOUR, onChange }: { when: When; template?: boolean; hour?: { time: string; endTime: string }; onChange: (patch: Partial<When>) => void }) {
  const allDay = !when.time;
  const errorId = useId();
  const wrong = endsBeforeStart(when);
  const ends = { 'aria-invalid': wrong || undefined, 'aria-describedby': wrong ? errorId : undefined };
  return (
    <>
      <SwitchRow quiet title={t('event.allDay')} checked={allDay} onChange={(on) => onChange(on ? { time: null, endTime: null } : hour)} />
      {!(template && allDay) && (
        <>
          <div className={GROUP_ROW}>
            <span className={FIELD_LABEL}>{t('event.starts')}</span>
            <span className="flex items-center gap-2">
              {!template && <PickerInput type="date" required aria-label={t('event.date')} value={when.date ?? ''} onValue={(v) => onChange({ date: v })} />}
              {!allDay && <PickerInput type="time" aria-label={t('event.time')} value={when.time ?? ''} onValue={(v) => onChange({ time: v || null })} />}
            </span>
          </div>
          <div>
            <div className={GROUP_ROW}>
              <span className={FIELD_LABEL}>{t('event.ends')}</span>
              <span className="flex items-center gap-2">
                {/* No end date ends on the start's day, shown faint; an empty field would show today's (Lars, 2026-12-02). */}
                {!template && <PickerInput type="date" {...ends} aria-label={t('event.endDate')} muted={!when.endDate} value={when.endDate ?? when.date ?? ''} onValue={(v) => onChange({ endDate: v || null })} />}
                {!allDay && <PickerInput type="time" {...ends} aria-label={t('event.endTime')} value={when.endTime ?? ''} onValue={(v) => onChange({ endTime: v || null })} />}
              </span>
            </div>
            {wrong && (
              <FieldError id={errorId} className="px-4 pb-2">
                {t(allDay || (when.endDate && when.endDate !== when.date) ? 'event.endsBefore' : 'event.endsBeforeSameDay')}
              </FieldError>
            )}
          </div>
        </>
      )}
    </>
  );
}
