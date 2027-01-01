import type { EventWhen as When } from '@gp/core';
import { useId, useRef, useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { useFlushOnLeaving, useTrySave } from '../../ui/AutoSave.tsx';
import { FieldError } from '../../ui/Floating.tsx';
import { FIELD_LABEL, GROUP_ROW, PopUp, SwitchRow } from '../../ui/Group.tsx';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { WEEKDAYS, weekdayName } from '../templates.ts';
import type { EventPage } from './data.ts';
import { madeWrong, typedWhen } from './when.ts';

/** Writes a change to the event `id`, as its form's fields do. */
export function useEventSave(id: string) {
  const db = useDb();
  const trySave = useTrySave();
  return (args: Record<string, unknown>) => trySave(db.mutate('updateEvent', { id, ...args, at: Date.now() }));
}

/**
 * When the event is: Hela dagen, then Börjar and Slutar (WhenRows). In the presentation's info sheet a part of the
 * form; on the event's page the sheet its time chip opens (EventHeader). A template has its Veckodag first, Ingen or a
 * day from Monday (Lars, 2026-12-07): Ny händelse's date starts on its next one. What is typed is written when its field
 * is left or the sheet closes, not a digit at a time. A change that ends the event before it starts is shown with what
 * is wrong and kept here, not written, until another makes it right (the day after as the end date, for an end after
 * midnight); then both are written.
 */
export function EventWhenRows({ page }: { page: EventPage }) {
  const save = useEventSave(page.id);
  /** What is changed and not in `page`: not written, or written (`saved`) and on its way back. */
  const [draft, setDraft] = useState<{ patch: Partial<When>; saved: boolean } | null>(null);
  const [seen, setSeen] = useState(page.updatedAt);
  if (page.updatedAt !== seen) {
    setSeen(page.updatedAt);
    if (draft?.saved) setDraft(null);
  }
  const when: When = { ...page, ...draft?.patch };
  const write = (patch: Partial<When>) => {
    // Typed back to what is stored: nothing to write.
    if ((Object.keys(patch) as (keyof When)[]).every((k) => patch[k] === page[k])) return setDraft(null);
    if (madeWrong(page, { ...page, ...patch })) return setDraft({ patch, saved: false });
    setDraft({ patch, saved: true });
    void save(patch).then((ok) => ok || setDraft((now) => (now?.patch === patch ? null : now)));
  };
  const leave = () => draft && !draft.saved && write(draft.patch);
  useFlushOnLeaving(leave);
  const change = (patch: Partial<When>, from: When, whole: boolean) => {
    const all = { ...draft?.patch, ...typedWhen(from, patch) };
    if (whole) write(all);
    else setDraft({ patch: all, saved: false });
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
      <WhenRows when={when} wrong={madeWrong(page, when)} template={page.isTemplate} onChange={change} onLeave={leave} />
    </>
  );
}

/** The hour turning Hela dagen off gives, as iOS gives a new event an hour. */
const AN_HOUR = { time: '11:00', endTime: '12:00' };

/**
 * Hela dagen, then Börjar and Slutar, each its date and time side by side, as Apple's Calendar (Lars, 2026-11-28): the
 * event's Tid and Ny händelse's second step, one and the same (Lars, 2026-12-07). An event has times or is all day; no
 * time is all day. A template has no dates, and all day neither row. `hour`: the times turning Hela dagen off gives.
 * `wrong`, an end before the start, is said under Slutar, on both its fields; an end after midnight is the day after.
 * `onChange` hears of each digit, with the times as they were when its field got focus (`from`), and whether the change
 * is whole as it is: Hela dagen's, and a start emptied, whose field goes with it. `onLeave`: a field was left.
 */
export function WhenRows({ when, wrong, template = false, hour = AN_HOUR, onChange, onLeave }: {
  when: When;
  wrong: boolean;
  template?: boolean;
  hour?: { time: string; endTime: string };
  onChange: (patch: Partial<When>, from: When, whole: boolean) => void;
  onLeave?: () => void;
}) {
  const allDay = !when.time;
  const errorId = useId();
  const ends = { 'aria-invalid': wrong || undefined, 'aria-describedby': wrong ? errorId : undefined };
  const entered = useRef<{ field: EventTarget; when: When } | null>(null);
  const typed = (patch: Partial<When>) => onChange(patch, entered.current?.when ?? when, patch.time === null);
  const focus = {
    onFocus: (e: { target: EventTarget }) => {
      if (entered.current?.field !== e.target) entered.current = { field: e.target, when };
    },
    onBlur: (e: { target: EventTarget }) => {
      // Another window in front leaves the field active here: what is typed on is still the same change.
      if (document.activeElement !== e.target) entered.current = null;
      onLeave?.();
    },
  };
  return (
    <>
      <SwitchRow quiet title={t('event.allDay')} checked={allDay} onChange={(on) => onChange(on ? { time: null, endTime: null } : hour, when, true)} />
      {!(template && allDay) && (
        <>
          <div className={GROUP_ROW}>
            <span className={FIELD_LABEL}>{t('event.starts')}</span>
            <span className="flex items-center gap-2">
              {!template && <PickerInput type="date" required {...focus} aria-label={t('event.date')} value={when.date ?? ''} onValue={(v) => typed({ date: v })} />}
              {!allDay && <PickerInput type="time" {...focus} aria-label={t('event.time')} value={when.time ?? ''} onValue={(v) => typed({ time: v || null })} />}
            </span>
          </div>
          <div>
            <div className={GROUP_ROW}>
              <span className={FIELD_LABEL}>{t('event.ends')}</span>
              <span className="flex items-center gap-2">
                {/* No end date ends on the start's day, shown faint; an empty field would show today's (Lars, 2026-12-02). */}
                {!template && <PickerInput type="date" {...focus} {...ends} aria-label={t('event.endDate')} muted={!when.endDate} value={when.endDate ?? when.date ?? ''} onValue={(v) => typed({ endDate: v || null })} />}
                {!allDay && <PickerInput type="time" {...focus} {...ends} aria-label={t('event.endTime')} value={when.endTime ?? ''} onValue={(v) => typed({ endTime: v || null })} />}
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
