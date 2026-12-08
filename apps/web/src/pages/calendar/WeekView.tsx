import { useEffect, useState, type ReactNode } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CHIP, CHIP_OFF, CHIP_ON, POPOVER, usePopover } from '../../ui/filterChip.ts';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '../../ui/icons.tsx';
import { CARD } from '../../ui/List.tsx';
import { usePhone } from '../../ui/usePhone.ts';
import { MonthFilter } from '../StartCalendar.tsx';
import { calendarList, CALENDAR_READS, rooms as roomsView, type EventRow, type Room } from './data.ts';
import { calendarOf, useCalendars } from './CalendarPill.tsx';
import { toneOf } from './tones.ts';
import { AllDay, DayColumn, HourLabels, roomName, type Look } from './WeekDay.tsx';
import { addDays, dayOf, hoursOf, mondayOf, NO_ROOM, weekDays, weekNumber, type Day } from './week.ts';

// Vecka on the start page (docs/planning.md, "Vecka"; Lars, 2026-11-30): a week as Apple's Calendar and Outlook show
// one, each event in its calendar's colour (docs/calendars.md; Lars, 2026-12-07: one colour while the church has one
// calendar), its rooms shown or hidden by a box in the list of rooms, in a dropdown; a phone shows the week as a strip
// of days and one day under it. A free hour booked by a tap.

/** Where a tap on a free hour books: the day, the hour, and the room when only one is shown. */
export type SlotAt = { date: string; time: string; roomIds: string[] };

const KEY = 'week-hidden-rooms';

/** The rooms hidden in Vecka, kept on this device as the start page's filters are. */
function useHiddenRooms(): [ReadonlySet<string>, (id: string) => void] {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const flip = (id: string) => {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    setHidden(next);
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      // storage refused: the choice holds until the page is left
    }
  };
  return [hidden, flip];
}

const minuteOfDay = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** The minute of the day now, again each minute: where the red line of now stands. */
function useMinuteOfDay(): number {
  const [now, setNow] = useState(minuteOfDay);
  useEffect(() => {
    const timer = setInterval(() => setNow(minuteOfDay()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// ‹ Idag › in one capsule, as the start page's search and ⋯ (Lars, 2026-12-07), as tall as it.
const PART = 'h-8 touch:h-10 grid place-items-center cursor-pointer hover:bg-stone-300/70 dark:hover:bg-raised-2';
const DIVIDER = <span aria-hidden="true" className="w-px h-4 bg-stone-400/40 dark:bg-white/15" />;
const shortDate = (iso: string, withYear = false) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
const weekday = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: 'short' });

/**
 * The week's number and its days, a button that opens a month to choose a day from, as iOS's Calendar's title: the day
 * chosen shows its week, and on a phone that day (Lars, 2026-12-07). The month opens at the week's.
 */
function WeekTitle({ week, today, onDay }: { week: string; today: string; onDay: (day: string) => void }) {
  const { open, toggle, close, button, box, style } = usePopover(340);
  const [month, setMonth] = useState(week.slice(0, 7));
  // The month's own days with events, read while it is open: Vecka's rows hold only the week shown.
  const monthRows = useDataReading((db) => (open ? calendarList(db, { month }) : Promise.resolve([])), [open, month], CALENDAR_READS);
  const days = new Set((monthRows ?? []).flatMap((r) => (r.date ? [r.date] : [])));
  return (
    // The offset on the outer box, not the button: a negative margin there takes the padding off its width, and the dates were cut.
    <div className="min-w-0 -ml-2">
      <h2>
        <AppButton
          variant="plain"
          ref={button}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="block min-w-0 max-w-full px-2 py-0.5 rounded-lg text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]"
          onClick={() => (setMonth(week.slice(0, 7)), toggle())}
        >
          <span className="flex items-center gap-1 text-lg/6 font-semibold">
            {t('week.title', { n: weekNumber(week) })}
            <ChevronDownIcon className="size-4 opacity-60" />
          </span>
          <span className="block text-secondary font-normal text-stone-500 dark:text-stone-400 truncate">{`${shortDate(week)} – ${shortDate(addDays(week, 6), true)}`}</span>
        </AppButton>
      </h2>
      {open && (
        <div ref={box} role="dialog" aria-label={t('week.pickDay')} className={POPOVER} style={style}>
          <MonthFilter month={month} onMonth={setMonth} day={null} onDay={(d) => (d && onDay(d), close())} today={today} days={days} />
        </div>
      )}
    </div>
  );
}

/**
 * One row (Lars, 2026-11-30: the calendar first): the week's number with its days under it, and ‹ Idag › in a capsule at the right,
 * `rooms` before them where the row has room for it.
 */
function WeekNav({ week, today, onWeek, onDay, rooms }: { week: string; today: string; onWeek: (monday: string) => void; onDay: (day: string) => void; rooms?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-2">
      <WeekTitle week={week} today={today} onDay={onDay} />
      <div className="shrink-0 flex items-center gap-1.5">
        {rooms && <span className="mr-3">{rooms}</span>}
        <span className="flex items-center rounded-full bg-stone-200/80 dark:bg-raised">
          <AppButton variant="plain" className={`${PART} w-10 touch:w-11 rounded-l-full`} aria-label={t('week.prev')} title={t('week.prev')} onClick={() => onWeek(addDays(week, -7))}>
            <ChevronLeftIcon className="size-4" />
          </AppButton>
          {DIVIDER}
          <AppButton variant="plain" className={`${PART} px-3.5 text-sm`} onClick={() => onWeek(mondayOf(today))}>
            {t('presentations.today')}
          </AppButton>
          {DIVIDER}
          <AppButton variant="plain" className={`${PART} w-10 touch:w-11 rounded-r-full`} aria-label={t('week.next')} title={t('week.next')} onClick={() => onWeek(addDays(week, 7))}>
            <ChevronRightIcon className="size-4" />
          </AppButton>
        </span>
      </div>
    </div>
  );
}

/** The rooms as boxes to tick, with the calendar of events without a room last: RoomMenu's list. */
function RoomChecks({ rooms, hidden, onFlip }: { rooms: Room[]; hidden: ReadonlySet<string>; onFlip: (id: string) => void }) {
  return (
    <ul aria-label={t('rooms.title')} className="space-y-0.5">
      {[...rooms.map((r) => r.id), NO_ROOM].map((id) => (
        <li key={id}>
          <label className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]">
            <input type="checkbox" className="size-4 cursor-pointer" checked={!hidden.has(id)} onChange={() => onFlip(id)} />
            <span className="truncate">{roomName(rooms, id)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/**
 * The rooms in a dropdown (Lars, 2026-11-30: as iPhone's Calendar keeps its calendars behind a button; on a wide screen
 * too, so the week has the whole width): a chip that says which are shown and opens the list to tick. The colours are
 * the calendars' (docs/calendars.md), so the rooms have none.
 */
function RoomMenu({ rooms, hidden, onFlip }: { rooms: Room[]; hidden: ReadonlySet<string>; onFlip: (id: string) => void }) {
  const { open, toggle, button, box, style } = usePopover(280);
  const ids = [...rooms.map((r) => r.id), NO_ROOM];
  const shown = ids.filter((id) => !hidden.has(id));
  const all = shown.length === ids.length;
  const text = all ? t('week.allRooms') : shown.length === 1 ? roomName(rooms, shown[0]!) : t('week.someRooms', { n: shown.length });
  return (
    <>
      <AppButton variant="plain" ref={button} aria-haspopup="dialog" aria-expanded={open} className={`${CHIP} px-3.5 max-w-full ${all ? CHIP_OFF : CHIP_ON}`} onClick={toggle}>
        <span className="sr-only">{`${t('rooms.title')}: `}</span>
        <span className="truncate">{text}</span>
        <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
      </AppButton>
      {open && (
        <div ref={box} role="dialog" aria-label={t('rooms.title')} className={POPOVER} style={style}>
          <RoomChecks rooms={rooms} hidden={hidden} onFlip={onFlip} />
        </div>
      )}
    </>
  );
}

/** A day's name and date over its column; today's date in a blue circle. */
function DayHead({ date, today }: { date: string; today: string }) {
  return (
    <span className="flex items-center justify-center gap-1.5 h-12">
      <span className="text-[13px] text-stone-500 dark:text-stone-400">{weekday(date)}</span>
      <span className={`min-w-7 h-7 px-1 rounded-full grid place-items-center text-base font-semibold ${date === today ? 'bg-sky-500 text-white' : ''}`}>{Number(date.slice(8))}</span>
    </span>
  );
}

export function WeekView({ rows, week, onWeek, today, onSlot }: { rows: EventRow[]; week: string; onWeek: (monday: string) => void; today: string; onSlot: (at: SlotAt) => void }) {
  const phone = usePhone();
  const rooms = useDataReading(roomsView, [], CALENDAR_READS) ?? [];
  const calendars = useCalendars() ?? [];
  const look: Look = { rooms, tone: (e) => toneOf(calendarOf(calendars, e.calendarId)?.color ?? 0) };
  const [hidden, flip] = useHiddenRooms();
  const [picked, setPicked] = useState<string | null>(null);
  const dates = weekDays(week);
  const days = dates.map((d) => dayOf(rows, d, hidden));
  const { start, end } = hoursOf(days);
  const now = useMinuteOfDay();
  // A tap books the one room shown, if only one is; otherwise the dialog asks.
  const shown = [...rooms.map((r) => r.id), NO_ROOM].filter((id) => !hidden.has(id));
  const only = shown.length === 1 ? shown[0] : undefined;
  const slot = (date: string, time: string) => onSlot({ date, time, roomIds: only && only !== NO_ROOM ? [only] : [] });
  const hasAllDay = days.some((d) => d.allDay.length);

  if (phone) {
    const date = picked && dates.includes(picked) ? picked : dates.includes(today) ? today : week;
    const day = days[dates.indexOf(date)]!;
    return (
      <div className="space-y-3">
        <WeekNav week={week} today={today} onWeek={onWeek} onDay={(d) => (onWeek(mondayOf(d)), setPicked(d))} />
        <div role="group" aria-label={t('week.days')} className="grid grid-cols-7 gap-0.5">
          {dates.map((d, i) => (
            <AppButton key={d} variant="plain" aria-pressed={d === date} aria-label={new Date(`${d}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} className="h-16 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer" onClick={() => setPicked(d)}>
              <span className="text-xs text-stone-500 dark:text-stone-400">{weekday(d)}</span>
              <span className={`size-8 rounded-full grid place-items-center text-base font-semibold ${d === date ? (d === today ? 'bg-sky-500 text-white' : 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900') : d === today ? 'text-sky-600 dark:text-sky-400' : ''}`}>{Number(d.slice(8))}</span>
              <Dots day={days[i]!} look={look} />
            </AppButton>
          ))}
        </div>
        <div className="px-2">
          <RoomMenu rooms={rooms} hidden={hidden} onFlip={flip} />
        </div>
        <section aria-label={new Date(`${date}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} className={CARD}>
          {day.allDay.length > 0 && (
            <div className="border-b-[0.5px] border-separator">
              <AllDay day={day} look={look} />
            </div>
          )}
          <div className="grid grid-cols-[3rem_minmax(0,1fr)]">
            <HourLabels start={start} end={end} row={44} />
            <DayColumn date={date} day={day} look={look} start={start} end={end} row={44} now={date === today ? now : null} onSlot={slot} />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-3">
        <WeekNav week={week} today={today} onWeek={onWeek} onDay={(d) => onWeek(mondayOf(d))} rooms={<RoomMenu rooms={rooms} hidden={hidden} onFlip={flip} />} />
        <section aria-label={t('week.title', { n: weekNumber(week) })} className={CARD}>
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b-[0.5px] border-separator">
            <span />
            {dates.map((d) => (
              <span key={d} className="border-l-[0.5px] border-separator">
                <DayHead date={d} today={today} />
                {hasAllDay && <AllDay day={days[dates.indexOf(d)]!} look={look} />}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
            <HourLabels start={start} end={end} row={40} />
            {dates.map((d, i) => (
              <DayColumn key={d} date={d} day={days[i]!} look={look} start={start} end={end} row={40} now={d === today ? now : null} onSlot={slot} />
            ))}
          </div>
        </section>
        <p className="px-2 text-secondary text-stone-500 dark:text-stone-400">{t('week.hint')}</p>
    </div>
  );
}

/** A dot in each colour of the calendars a day has events in, as iOS's Calendar marks a day. */
function Dots({ day, look }: { day: Day; look: Look }) {
  const dots = [...new Set([...day.allDay.map((a) => a.event), ...day.blocks.map((b) => b.event)].map((e) => look.tone(e).dot))].slice(0, 4);
  return (
    <span aria-hidden className="h-1.5 flex gap-0.5">
      {dots.map((dot) => (
        <span key={dot} className={`size-1.5 rounded-full ${dot}`} />
      ))}
    </span>
  );
}
