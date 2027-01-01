import { endsBeforeStart, EVENT_LIMITS, nextWeekday, type EventWhen as When } from '@gp/core';
import { useState, type ReactNode } from 'react';
import { useData, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { CAPTION } from '../../ui/Group.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { Dropdown } from '../../ui/Dropdown.tsx';
import { CheckIcon, ChevronUpDownIcon, DesktopIcon, PlusIcon } from '../../ui/icons.tsx';
import { RowChevron } from '../../ui/List.tsx';
import { GROUP, ICON_GROUP, Sheet, SHEET_ROW } from '../../ui/Sheet.tsx';
import { markCreated } from '../../ui/justCreated.ts';
import { navigate } from '../../ui/router.ts';
import { localClock } from '../dashboard.ts';
import { CalendarChoices, CalendarDot, calendarOf, calendarsShown, useCalendars } from './CalendarPill.tsx';
import { DEFAULT_FIELDS, eventTemplates, rooms as roomsView, whenLine, whenText, type Calendar } from './data.ts';
import { useRentals } from './Rentals.tsx';
import { TemplatesCaption } from '../TemplatePicker.tsx';
import { WhenRows } from './EventWhen.tsx';
import { addDays } from './week.ts';
import { typedWhen } from './when.ts';
import type { SlotAt } from './WeekView.tsx';

// Ny händelse (docs/planning.md, "Templates"), in two steps (Lars, 2026-12-07): first what it starts from, the church's
// templates under Mallar, each with its time and rooms, and Tom händelse and Bara en presentation under Utan mall; then
// when, its date, times and rooms, the template's to start with, and Skapa; both sheets. A template naming a presentation template
// gives the event its presentation too. While the organisation has no template, Gudstjänst with the usual fields is
// offered in its place. The + of the start page opens it (Lars, 2026-11-29), so Bara en presentation, the rare one
// without tasks, is here too.

/** A new event's times without a template: an hour, as iOS gives one, at the church's usual 11 (Lars, 2026-11-28). */
export const NEW_HOUR = { time: '11:00', endTime: '12:00' };

/** When a change is made, as the mutators take it. */
const stamp = () => Date.now();

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** `time` moved by `by` minutes, `HH:MM`, at most a minute before midnight. */
function later(time: string, by: number): string {
  const m = Math.min(minutes(time) + by, 23 * 60 + 59);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** What the second step starts from: the event's title, its template or fields, and its times and rooms. */
interface Chosen {
  title: string;
  heading: string;
  template: string | null;
  fields: string[];
  presentation: boolean;
  time: string;
  endTime: string;
  roomIds: string[];
  /** The template's day of the week: the date starts on its next one. */
  weekday: number | null;
  /** The template's calendar; none for the church's first. */
  calendarId?: string;
}

/**
 * `at`: a free hour tapped in Vecka (docs/planning.md, "Vecka"): its day and time over the template's, an hour long, and
 * the room shown, picked already; a day of its all-day row, the day with no time.
 */
export function NewEventDialog({ today, at, manage, onClose, onPresentation }: { today: string; at?: SlotAt; manage: boolean; onClose: () => void; onPresentation: () => void }) {
  // A rental's template is an Admin's while the church has rentals on (Rentals.tsx): the others are not offered it.
  const rentals = useRentals();
  const templates = useData(eventTemplates, [])?.filter((tp) => !(rentals.on && !rentals.manage && tp.renter !== null));
  const list = useCalendars();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // From Vecka's free hour its day, its time an hour long, and its room; else the template's.
  const choose = (c: Omit<Chosen, 'time' | 'endTime' | 'roomIds'> & { time: string | null; endTime: string | null; roomIds: string[] }) =>
    setChosen({
      ...c,
      time: at ? (at.time ?? '') : (c.time ?? ''),
      endTime: at ? (at.time ? later(at.time, 60) : '') : (c.endTime ?? ''),
      roomIds: at?.roomIds.length ? at.roomIds : c.roomIds,
    });

  const choices = templates?.length
    ? templates.map((tp) => ({
        key: tp.id,
        title: tp.title || t('calendar.untitled'),
        // Its weekday, time and rooms (or place), what most often tells two templates apart (Lars, 2026-12-07); none
        // from Vecka's free hour, whose day and time the event takes in their place (Lars, 2026-12-07: the template's
        // 11:00 read wrong over the 18:00 tapped).
        detail: at ? undefined : [whenLine(tp), tp.where].filter(Boolean).join(' · '),
        run: () => choose({ title: tp.title, heading: tp.title || t('calendar.untitled'), template: tp.id, fields: [], presentation: !!tp.presentation, time: tp.time, endTime: tp.endTime, roomIds: tp.rooms.map((r) => r.id), weekday: tp.weekday, calendarId: tp.calendarId }),
        // Its calendar's colour before its name, while the church has two or more (docs/calendars.md).
        dot: calendarsShown(list) ? calendarOf(list, tp.calendarId)?.color : undefined,
      }))
    : [{ key: 'default', title: t('calendar.defaultTemplate'), detail: at ? undefined : whenText({ ...NEW_HOUR, endDate: null }), run: () => choose({ title: t('calendar.defaultTemplate'), heading: t('calendar.defaultTemplate'), template: null, fields: DEFAULT_FIELDS, presentation: false, ...NEW_HOUR, roomIds: [], weekday: null }) }];

  // Vecka's free hour its day; else a template's weekday its next one, today while its start is still to come.
  const dateOf = (c: Chosen) => at?.date ?? (c.weekday !== null ? nextWeekday(c.weekday, c.time || null, localClock()) : today);
  if (chosen) return <NewEventWhen chosen={chosen} date={dateOf(chosen)} onBack={() => setChosen(null)} />;
  return (
    // A sheet, as the event's Tid and Plats are: grey under white groups (Lars, 2026-12-07).
    <Sheet title={t('calendar.new')} onClose={onClose}>
      {/* Hantera mallar beside the caption, as Skapa presentation has it, for who may change them (Lars, 2026-12-12). */}
      <ChoiceList label={t('calendar.templates')} rows={choices} caption={<TemplatesCaption label={t('calendar.templates')} manage={manage ? { page: 'eventTemplates' } : null} onLeave={onClose} />} />
      <ChoiceList
        label={t('calendar.withoutTemplate')}
        rows={[
          { key: 'none', icon: <PlusIcon className="size-5" />, title: t('calendar.noTemplate'), run: () => choose({ title: '', heading: t('calendar.noTemplate'), template: null, fields: [], presentation: false, ...NEW_HOUR, roomIds: [], weekday: null }) },
          { key: 'presentation', icon: <DesktopIcon className="size-5" />, title: t('calendar.onlyPresentation'), run: onPresentation },
        ]}
      />
    </Sheet>
  );
}

/** A heading (`caption` in its place, if given) and its rows, each opening what it names. */
function ChoiceList({ label, rows, caption }: { label: string; rows: { key: string; title: string; detail?: string; icon?: ReactNode; dot?: number; run: () => void }[]; caption?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      {caption ?? <p className={CAPTION}>{label}</p>}
      <ul className={rows.some((c) => c.icon) ? ICON_GROUP : GROUP} aria-label={label}>
        {rows.map((c) => (
          <li key={c.key}>
            <AppButton variant="plain" className={`w-full flex items-center gap-3.5 px-4 ${SHEET_ROW} py-2 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]`} onClick={c.run}>
              {c.icon && <span className="text-sky-600 dark:text-sky-400">{c.icon}</span>}
              {c.dot !== undefined && <CalendarDot color={c.dot} />}
              <span className="flex-1 min-w-0">
                <span className="block truncate">{c.title}</span>
                {c.detail && <span className="block text-[13px] text-stone-500 dark:text-stone-400 truncate">{c.detail}</span>}
              </span>
              <RowChevron />
            </AppButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The second step: the title, the template's name to start with (Lars, 2026-12-07), when, the date, the times and the
 * rooms, then Skapa, which makes the event and opens it.
 */
function NewEventWhen({ chosen, date: start, onBack }: { chosen: Chosen; date: string; onBack: () => void }) {
  const db = useDb();
  const trySave = useTrySave();
  const allRooms = useData(roomsView, []);
  const [title, setTitle] = useState(chosen.title);
  // A template that ends before it starts ends after midnight: the day after.
  const overnight = !!chosen.time && !!chosen.endTime && chosen.endTime < chosen.time;
  const [when, setWhen] = useState<When>({ date: start, endDate: overnight ? addDays(start, 1) : null, time: chosen.time || null, endTime: (chosen.time && chosen.endTime) || null });
  const [roomIds, setRoomIds] = useState(chosen.roomIds);
  const list = useCalendars();
  const [calendarId, setCalendarId] = useState(chosen.calendarId);
  const [busy, setBusy] = useState(false);
  // A new start keeps the length the event had when its field got focus, as iOS's Calendar does, at most to midnight; a
  // new date keeps the days.
  const change = (patch: Partial<When>, from: When) => {
    const { time, endTime } = from;
    const end = patch.time && patch.endTime === undefined ? { endTime: time && endTime && endTime > time ? later(patch.time, minutes(endTime) - minutes(time)) : endTime } : {};
    setWhen((w) => ({ ...w, ...typedWhen(from, patch), ...end }));
  };

  const make = async () => {
    if (busy || !when.date) return;
    // Slutar says what is wrong already (WhenRows): Skapa takes the focus there.
    if (endsBeforeStart(when)) return document.querySelector<HTMLElement>('[role="dialog"] [aria-invalid="true"]')?.focus();
    setBusy(true);
    const id = newId();
    const from = chosen.template ? { template: chosen.template, ...(chosen.presentation ? { presentationId: newId() } : {}) } : {};
    const times = { time: when.time, endTime: when.time && when.endTime ? when.endTime : null, endDate: when.endDate };
    // The calendar chosen; none named gives the template's, else the church's first (the core decides).
    const ok = await trySave(db.mutate('createEvent', { id, title: title.trim(), date: when.date, ...from, ...times, ...(calendarId ? { calendarId } : {}), at: stamp() }));
    for (const name of ok ? chosen.fields : []) await trySave(db.mutate('addEventField', { id: newId(), eventId: id, name }));
    // The template's rooms come with it; others chosen here take their place.
    if (ok && (roomIds.length || chosen.roomIds.length) && roomIds.join() !== chosen.roomIds.join()) await trySave(db.mutate('setEventRooms', { eventId: id, roomIds, at: stamp() }));
    setBusy(false);
    if (!ok) return;
    markCreated(id); // the focus on its heading (EventHeader)
    navigate({ page: 'event', id });
  };

  return (
    // ‹ and Escape go back to the templates, one step at a time; Skapa at the right, as iOS's sheets have their action.
    <Sheet
      title={chosen.heading}
      back
      onClose={onBack}
      trailing={
        <AppButton disabled={busy || !when.date} onClick={() => void make()}>
          {t('common.create')}
        </AppButton>
      }
    >
      {/* The title first, as iOS's new event has it; ready to type in when it starts empty (Tom händelse). */}
      <div className={GROUP}>
        <FloatingInput
          bare
          label={t('event.title')}
          placeholder={t('event.addTitle')}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- Tom händelse's first thing to do
          autoFocus={!chosen.title}
          value={title}
          maxChars={EVENT_LIMITS.title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void make();
          }}
        />
      </div>
      {/* Hela dagen, Börjar and Slutar, as the event's Tid has them (WhenRows; Lars, 2026-12-07). */}
      <div className={GROUP}>
        <WhenRows when={when} wrong={endsBeforeStart(when)} hour={{ time: chosen.time || '11:00', endTime: chosen.endTime || '12:00' }} onChange={change} />
      </div>
      {/* Ticked as the event's place chip has them (EventRooms.tsx). */}
      {!!allRooms?.length && (
        <div className="space-y-1.5">
          <p className={CAPTION}>{t('event.rooms')}</p>
          <ul className={GROUP} aria-label={t('event.rooms')}>
            {allRooms.map((r) => {
              const on = roomIds.includes(r.id);
              return (
                <li key={r.id}>
                  <AppButton variant="plain" aria-pressed={on} className={`w-full ${SHEET_ROW} px-4 flex items-center justify-between gap-3 text-left cursor-pointer`} onClick={() => setRoomIds(on ? roomIds.filter((x) => x !== r.id) : [...roomIds, r.id])}>
                    <span className="truncate">{r.name}</span>
                    {on && <CheckIcon className="size-5 shrink-0 text-sky-500" />}
                  </AppButton>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {/* Its calendar under the rooms, the template's to start with, while the church has two or more (docs/calendars.md). */}
      {calendarsShown(list) && <CalendarRow list={list} chosen={calendarOf(list, calendarId)?.id} onChoose={setCalendarId} />}
    </Sheet>
  );
}

/** Kalender, a row that opens the church's calendars, a tick on the one chosen. */
function CalendarRow({ list, chosen, onChoose }: { list: Calendar[]; chosen: string | undefined; onChoose: (id: string) => void }) {
  const calendar = calendarOf(list, chosen);
  return (
    <div className={GROUP}>
      <Dropdown
        className="w-full"
        menuClassName="w-64 p-1.5 rounded-xl!"
        button={{ 'aria-label': t('event.calendarOf', { name: calendar?.name ?? '' }), className: `w-full ${SHEET_ROW} px-4 flex items-center gap-3 text-left cursor-pointer` }}
        trigger={
          <>
            <span className="flex-1">{t('event.calendar')}</span>
            {calendar && <CalendarDot color={calendar.color} />}
            <span className="truncate text-stone-500 dark:text-stone-400">{calendar?.name}</span>
            <ChevronUpDownIcon className="size-4 shrink-0 text-stone-400" />
          </>
        }
      >
        <CalendarChoices list={list} chosen={calendar?.id} onChoose={onChoose} />
      </Dropdown>
    </div>
  );
}
