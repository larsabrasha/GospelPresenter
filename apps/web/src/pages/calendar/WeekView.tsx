import { useEffect, useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../../ui/icons.tsx';
import { CARD } from '../../ui/List.tsx';
import { usePhone } from '../../ui/usePhone.ts';
import { CALENDAR_READS, rooms as roomsView, type EventRow, type Room } from './data.ts';
import { AllDay, DayColumn, HourLabels, roomName, toneOf } from './WeekDay.tsx';
import { addDays, dayOf, hoursOf, mondayOf, NO_ROOM, weekDays, weekNumber, type Day } from './week.ts';

// Vecka on the start page (docs/planning.md, "Vecka"; Lars, 2026-11-30): a week as Apple's Calendar and Outlook show
// one, each room a calendar of its own colour, shown or hidden by a box in the list of rooms (chips where there is no
// room for the list); a phone shows the week as a strip of days and one day under it. A free hour booked by a tap.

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

const ROUND = 'size-9 touch:size-11 rounded-full grid place-items-center cursor-pointer bg-stone-200/80 hover:bg-stone-300/70 dark:bg-raised dark:hover:bg-raised-2';
const shortDate = (iso: string, withYear = false) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
const weekday = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: 'short' });

/** ‹ Idag › and the week's number and days. */
function WeekNav({ week, today, onWeek }: { week: string; today: string; onWeek: (monday: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-2">
      <AppButton variant="plain" className={ROUND} aria-label={t('week.prev')} title={t('week.prev')} onClick={() => onWeek(addDays(week, -7))}>
        <ChevronLeftIcon className="size-4" />
      </AppButton>
      <AppButton variant="plain" className="h-9 touch:h-11 px-4 rounded-full text-sm cursor-pointer bg-stone-200/80 hover:bg-stone-300/70 dark:bg-raised dark:hover:bg-raised-2" onClick={() => onWeek(mondayOf(today))}>
        {t('presentations.today')}
      </AppButton>
      <AppButton variant="plain" className={ROUND} aria-label={t('week.next')} title={t('week.next')} onClick={() => onWeek(addDays(week, 7))}>
        <ChevronRightIcon className="size-4" />
      </AppButton>
      <h2 className="ml-2 text-lg font-semibold">{t('week.title', { n: weekNumber(week) })}</h2>
      <span className="text-sm text-stone-500 dark:text-stone-400">{`${shortDate(week)} – ${shortDate(addDays(week, 6), true)}`}</span>
    </div>
  );
}

/** The rooms as boxes to tick, with the calendar of events without a room last: the list beside a wide week. */
function RoomChecks({ rooms, hidden, onFlip }: { rooms: Room[]; hidden: ReadonlySet<string>; onFlip: (id: string) => void }) {
  return (
    <ul aria-label={t('rooms.title')} className="space-y-0.5">
      {[...rooms.map((r) => r.id), NO_ROOM].map((id) => (
        <li key={id}>
          <label className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]">
            <input type="checkbox" className="size-4 cursor-pointer" style={{ accentColor: toneOf(rooms, id).accent }} checked={!hidden.has(id)} onChange={() => onFlip(id)} />
            <span className="truncate">{roomName(rooms, id)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** The rooms as chips to turn on and off, where the list has no room. */
function RoomChips({ rooms, hidden, onFlip }: { rooms: Room[]; hidden: ReadonlySet<string>; onFlip: (id: string) => void }) {
  return (
    <div role="group" aria-label={t('rooms.title')} className="flex flex-wrap gap-1.5 px-2">
      {[...rooms.map((r) => r.id), NO_ROOM].map((id) => {
        const on = !hidden.has(id);
        const tone = toneOf(rooms, id);
        return (
          <AppButton key={id} variant="plain" aria-pressed={on} className={`h-8 touch:h-9 px-3 rounded-full text-sm inline-flex items-center gap-1.5 cursor-pointer ${on ? tone.block : 'text-stone-500 dark:text-stone-400 ring-1 ring-inset ring-separator'}`} onClick={() => onFlip(id)}>
            <span className={`size-2 rounded-full ${on ? tone.dot : 'bg-stone-400'}`} />
            {roomName(rooms, id)}
          </AppButton>
        );
      })}
    </div>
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
        <WeekNav week={week} today={today} onWeek={onWeek} />
        <div role="group" aria-label={t('week.days')} className="grid grid-cols-7 gap-0.5">
          {dates.map((d, i) => (
            <AppButton key={d} variant="plain" aria-pressed={d === date} aria-label={new Date(`${d}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} className="h-16 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer" onClick={() => setPicked(d)}>
              <span className="text-xs text-stone-500 dark:text-stone-400">{weekday(d)}</span>
              <span className={`size-8 rounded-full grid place-items-center text-base font-semibold ${d === date ? (d === today ? 'bg-sky-500 text-white' : 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900') : d === today ? 'text-sky-600 dark:text-sky-400' : ''}`}>{Number(d.slice(8))}</span>
              <Dots day={days[i]!} rooms={rooms} />
            </AppButton>
          ))}
        </div>
        <RoomChips rooms={rooms} hidden={hidden} onFlip={flip} />
        <section aria-label={new Date(`${date}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} className={CARD}>
          {day.allDay.length > 0 && (
            <div className="border-b-[0.5px] border-separator">
              <AllDay day={day} rooms={rooms} />
            </div>
          )}
          <div className="grid grid-cols-[3rem_minmax(0,1fr)]">
            <HourLabels start={start} end={end} row={44} />
            <DayColumn date={date} day={day} rooms={rooms} start={start} end={end} row={44} now={date === today ? now : null} onSlot={slot} />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex gap-5">
      <aside className="hidden lg:block w-48 shrink-0 pt-14 space-y-4">
        <RoomChecks rooms={rooms} hidden={hidden} onFlip={flip} />
        <p className="px-2.5 text-xs text-stone-500 dark:text-stone-400">{t('week.hint')}</p>
      </aside>
      <div className="flex-1 min-w-0 space-y-3">
        <WeekNav week={week} today={today} onWeek={onWeek} />
        <div className="lg:hidden">
          <RoomChips rooms={rooms} hidden={hidden} onFlip={flip} />
        </div>
        <section aria-label={t('week.title', { n: weekNumber(week) })} className={CARD}>
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b-[0.5px] border-separator">
            <span />
            {dates.map((d) => (
              <span key={d} className="border-l-[0.5px] border-separator">
                <DayHead date={d} today={today} />
                {hasAllDay && <AllDay day={days[dates.indexOf(d)]!} rooms={rooms} />}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
            <HourLabels start={start} end={end} row={40} />
            {dates.map((d, i) => (
              <DayColumn key={d} date={d} day={days[i]!} rooms={rooms} start={start} end={end} row={40} now={d === today ? now : null} onSlot={slot} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/** A dot in each colour of the rooms a day has events in, as iOS's Calendar marks a day. */
function Dots({ day, rooms }: { day: Day; rooms: Room[] }) {
  const ids = [...new Set([...day.allDay.map((a) => a.room), ...day.blocks.map((b) => b.room)])].slice(0, 4);
  return (
    <span aria-hidden className="h-1.5 flex gap-0.5">
      {ids.map((id) => (
        <span key={id} className={`size-1.5 rounded-full ${toneOf(rooms, id).dot}`} />
      ))}
    </span>
  );
}
