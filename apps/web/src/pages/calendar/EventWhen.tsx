import type { EventWhen as When } from '@gp/core';
import { useEffect, useEffectEvent, useId, useRef, useState, type FocusEvent } from 'react';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { useFlushOnLeaving, useTrySave } from '../../ui/AutoSave.tsx';
import { SAVE_AFTER_MS } from '../../ui/debounce.ts';
import { FieldError } from '../../ui/Floating.tsx';
import { FIELD_LABEL, GROUP_ROW, PopUp, SwitchRow } from '../../ui/Group.tsx';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { WEEKDAYS, weekdayName } from '../templates.ts';
import { fullDate } from '../dashboard.ts';
import type { EventPage } from './data.ts';
import { endsNextDay, madeWrong, whenBack, whenToWrite, whenWith, type HalfTyped } from './when.ts';

/** Writes a change to the event `id`, as its form's fields do. */
export function useEventSave(id: string) {
  const db = useDb();
  const trySave = useTrySave();
  return (args: Record<string, unknown>) => trySave(db.mutate('updateEvent', { id, ...args, at: Date.now() }));
}

/**
 * When the event is: Hela dagen, then Börjar and Slutar (WhenRows). In the presentation's info sheet a part of the
 * form; on the event's page the sheet its time chip opens (EventHeader). A template has its Veckodag first, Ingen or a
 * day from Monday (Lars, 2026-12-07): Ny händelse's date starts on its next one. What is typed is written as in other
 * fields (AutoSaveField): a moment after the last key, and at once when the field is left, the sheet closes or the page
 * goes out of sight; a start emptied, which makes the event all day, only once it is left so. An end after midnight is
 * the day after by itself (issue 172). A change that ends the event before it starts is shown with what is wrong and
 * kept here, not written, until another makes it right (the day after as the end date, for more than 12 hours); then
 * both are written. What a pause in the typing wrote before it went wrong is taken back, so the event left with the
 * error has the times it had (issue 136).
 */
export function EventWhenRows({ page }: { page: EventPage }) {
  const save = useEventSave(page.id);
  /** What is changed and not written. */
  const [draft, setDraft] = useState<Partial<When> | null>(null);
  /** The event as the last write leaves it, until `page` has it: the next change is counted from this. */
  const [sent, setSent] = useState<When | null>(null);
  /** What is written while its field is still typed in, which the next digit counts from (`whenToWrite`) or takes back (`whenBack`). */
  const [halfTyped, setHalfTyped] = useState<HalfTyped | null>(null);
  const [seen, setSeen] = useState(page.updatedAt);
  if (page.updatedAt !== seen) {
    setSeen(page.updatedAt);
    setSent(null);
  }
  const stored: When = sent ?? page;
  const when = draft ? whenWith(stored, draft) : stored;
  const send = (patch: Partial<When>, next: When) => {
    setSent(next);
    void save(patch).then((ok) => ok || setSent((now) => (now === next ? null : now)));
  };
  const write = (patch: Partial<When>, typing: boolean) => {
    // Typed back to what is stored: nothing to write.
    if ((Object.keys(patch) as (keyof When)[]).every((k) => patch[k] === stored[k])) return setDraft(null);
    const next = whenWith(stored, patch);
    const back = halfTyped ? whenBack(halfTyped, stored) : {};
    const before = { ...stored, ...back };
    if (madeWrong(stored, next)) {
      // Not written, and a digit of it that was (02:00 on the way to 23:00) is taken back.
      setHalfTyped(halfTyped && typing ? { before, made: before } : null);
      if (Object.keys(back).length) send(back, before);
      return;
    }
    setDraft(null);
    setHalfTyped(typing ? { before, made: next } : null);
    send(patch, next);
  };
  /** Writes what is not written. `typing`: its field still has focus, and a start empty there may be on its way to another. */
  const flush = (typing: boolean) => {
    if (!typing) setHalfTyped(null);
    if (draft && !(typing && draft.time === null)) write(draft, typing);
  };
  useFlushOnLeaving((why) => flush(why === 'hidden'));
  const pause = useEffectEvent(() => flush(true));
  useEffect(() => {
    if (!draft) return undefined;
    const timer = setTimeout(() => pause(), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  const change = (patch: Partial<When>, from: When, whole: boolean) => {
    const all = { ...draft, ...whenToWrite(patch, { from, made: halfTyped?.made ?? null, stored }) };
    setDraft(all);
    if (whole) write(all, false);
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
      <WhenRows when={when} wrong={madeWrong(stored, when)} template={page.isTemplate} onChange={change} onLeave={flush} />
    </>
  );
}

/** The hour turning Hela dagen off gives, as iOS gives a new event an hour. */
const AN_HOUR = { time: '11:00', endTime: '12:00' };

/**
 * Hela dagen, then Börjar and Slutar, each its date and time side by side, as Apple's Calendar (Lars, 2026-11-28): the
 * event's Tid and Ny händelse's second step, one and the same (Lars, 2026-12-07). An event has times or is all day; no
 * time is all day. A template has no dates, and all day neither row. `hour`: the times turning Hela dagen off gives.
 * `wrong`, an end before the start, is said under Slutar, on both its fields; so is an end after midnight, the day after.
 * `onChange` hears of each digit, with the times as they were when its field got focus (`from`), and whether the change
 * is whole as it is, Hela dagen's. `onLeave`: a field was left, or (`typing`) only its window. A start is empty for a
 * moment while another is typed, so its field stays until it is left; left empty, the event is all day.
 */
export function WhenRows({ when, wrong, template = false, hour = AN_HOUR, onChange, onLeave }: {
  when: When;
  wrong: boolean;
  template?: boolean;
  hour?: { time: string; endTime: string };
  onChange: (patch: Partial<When>, from: When, whole: boolean) => void;
  onLeave?: (typing: boolean) => void;
}) {
  const [emptied, setEmptied] = useState(false);
  const allDay = !when.time && !emptied;
  const noteId = useId();
  const nextDay = !wrong && endsNextDay(when);
  const ends = { 'aria-invalid': wrong || undefined, 'aria-describedby': wrong || nextDay ? noteId : undefined };
  const entered = useRef<{ field: EventTarget; when: When } | null>(null);
  const typed = (patch: Partial<When>) => onChange(patch, entered.current?.when ?? when, false);
  const focus = {
    onFocus: (e: FocusEvent) => {
      if (entered.current?.field !== e.target) entered.current = { field: e.target, when };
    },
    onBlur: (e: FocusEvent) => {
      // Another window in front leaves the field active here: what is typed on is still the same change.
      if (document.activeElement === e.target) return onLeave?.(true);
      entered.current = null;
      // Hela dagen pressed on an empty start turns it on, not off again: its change comes next.
      if (emptied && e.relatedTarget?.getAttribute('role') === 'switch') return undefined;
      setEmptied(false);
      return onLeave?.(false);
    },
  };
  const turnAllDay = (on: boolean) => {
    setEmptied(false);
    onChange(on ? { time: null, endTime: null } : hour, when, true);
  };
  const typeStart = (v: string) => {
    setEmptied(!v);
    typed({ time: v || null });
  };
  return (
    <>
      <SwitchRow quiet title={t('event.allDay')} checked={allDay} onChange={turnAllDay} />
      {!(template && allDay) && (
        <>
          <div className={GROUP_ROW}>
            <span className={FIELD_LABEL}>{t('event.starts')}</span>
            <span className="flex items-center gap-2">
              {!template && <PickerInput type="date" required {...focus} aria-label={t('event.date')} value={when.date ?? ''} onValue={(v) => typed({ date: v })} />}
              {!allDay && <PickerInput type="time" {...focus} aria-label={t('event.time')} value={when.time ?? ''} onValue={typeStart} />}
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
              <FieldError id={noteId} className="px-4 pb-2">
                {t(allDay || (when.endDate && when.endDate !== when.date) ? 'event.endsBefore' : 'event.endsBeforeSameDay')}
              </FieldError>
            )}
            {nextDay && (
              <p id={noteId} role="status" className="px-4 pb-2 text-sm text-stone-500 dark:text-stone-400">
                {t('event.endsNextDay', { when: [when.endDate && fullDate(when.endDate, false), when.endTime].filter(Boolean).join(' ') })}
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}
