import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { CARD } from '../../ui/List.tsx';
import { usePhone } from '../../ui/usePhone.ts';
import { CALENDAR_READS, rooms as roomsView, type EventRow } from './data.ts';
import { calendarOf, useStartCalendars } from './CalendarPill.tsx';
import { toneOf } from './tones.ts';
import { AllDay, DayColumn, HourLabels, type Look } from './WeekDay.tsx';
import { roomIds } from './RoomFilter.tsx';
import { dayOf, mondayOf, morningOf, NO_ROOM, weekday, weekdayColour, weekDays, weekendTint, weekNumber } from './week.ts';
import { WeekNav } from './WeekNav.tsx';
import { WeekPhone } from './WeekPhone.tsx';

// Vecka on the start page (docs/planning.md, "Vecka"; Lars, 2026-11-30): a week as Apple's Calendar and Outlook show
// one, each event in its calendar's colour (docs/calendars.md; Lars, 2026-12-07: one colour while the church has one
// calendar), the rooms Lokaler hides left out (RoomFilter.tsx, among the filters); a phone shows the week as a strip
// of days and one day under it. A free hour booked by a tap.

/** An hour's height in a computer's Vecka, px. */
const ROW = 40;

/** Where a tap on a free hour books: the day, the hour (none from the all-day row), and the room when only one is shown. */
export type SlotAt = { date: string; time: string | null; roomIds: string[] };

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

/** A day's name and date over its column; today's date in a blue circle. */
function DayHead({ date, today }: { date: string; today: string }) {
  return (
    <span className="flex items-center justify-center gap-1.5 h-12">
      <span className={`text-[13px] ${weekdayColour(date)}`}>{weekday(date)}</span>
      <span className={`min-w-7 h-7 px-1 rounded-full grid place-items-center text-base font-semibold ${date === today ? 'bg-sky-500 text-white' : ''}`}>{Number(date.slice(8))}</span>
    </span>
  );
}

/**
 * `day`: the day shown, its week with it (a phone shows the day, a computer the week); the start page keeps it in its
 * address, so back from an event's page comes to it (startUrl.ts).
 */
export function WeekView({ rows, day, onDay, today, onSlot, hidden }: { rows: EventRow[]; day: string; onDay: (day: string) => void; today: string; onSlot: (at: SlotAt) => void; hidden: ReadonlySet<string> }) {
  const phone = usePhone();
  const rooms = useDataReading(roomsView, [], CALENDAR_READS) ?? [];
  const calendars = useStartCalendars() ?? [];
  const look: Look = { rooms, tone: (e) => toneOf(calendarOf(calendars, e.calendarId)?.color ?? 0) };
  const week = mondayOf(day);
  // To a week: today, when it is in it, else its Monday.
  const onWeek = (monday: string) => onDay(weekDays(monday).includes(today) ? today : monday);
  const dates = weekDays(week);
  const days = dates.map((d) => dayOf(rows, d, hidden));
  // The whole day, 00–24, opened at the morning, as Apple's Calendar (Lars, 2026-12-13); the hours scroll under the days'
  // names, the card as tall as the page's room, as Tabell's.
  const hours = useRef<HTMLDivElement>(null);
  const morning = morningOf(days);
  useLayoutEffect(() => {
    if (hours.current) hours.current.scrollTop = morning * ROW;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as Vecka opens; a week turned to keeps the place.
  }, [phone]);
  const now = useMinuteOfDay();
  // A tap books the one room shown, if only one is; otherwise the dialog asks.
  const shown = roomIds(rooms).filter((id) => !hidden.has(id));
  const only = shown.length === 1 ? shown[0] : undefined;
  const slot = (date: string, time: string | null) => onSlot({ date, time, roomIds: only && only !== NO_ROOM ? [only] : [] });

  if (phone) return <WeekPhone rows={rows} date={day} onDate={onDay} onWeek={onWeek} today={today} hidden={hidden} look={look} now={now} onSlot={slot} />;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
        <WeekNav week={week} today={today} onWeek={onWeek} onDay={(d) => onWeek(mondayOf(d))} />
        <section aria-label={t('week.title', { n: weekNumber(week) })} className={`${CARD} min-h-0 flex flex-col`}>
          {/* The same gutter as the hours' scroll bar, so the days' names stand over their columns. */}
          <div className="shrink-0 overflow-y-hidden [scrollbar-gutter:stable] grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b-[0.5px] border-separator">
            {/* The all-day row's name at its left, as Apple's Calendar has it. */}
            <span className="flex flex-col justify-end">
              <span className="h-6 pr-2 text-right text-[11px]/6 text-stone-500 dark:text-stone-400">{t('week.allDay')}</span>
            </span>
            {dates.map((d) => (
              <span key={d} className={`border-l-[0.5px] border-separator ${weekendTint(d)}`}>
                <DayHead date={d} today={today} />
                <AllDay date={d} day={days[dates.indexOf(d)]!} look={look} onSlot={(date) => slot(date, null)} />
              </span>
            ))}
          </div>
          <div ref={hours} data-testid="week-hours" className="min-h-0 overflow-y-auto [scrollbar-gutter:stable] grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
            <HourLabels start={0} end={24} row={ROW} />
            {dates.map((d, i) => (
              <DayColumn key={d} date={d} day={days[i]!} look={look} start={0} end={24} row={ROW} now={d === today ? now : null} onSlot={slot} />
            ))}
          </div>
        </section>
        <p className="shrink-0 px-2 text-secondary text-stone-500 dark:text-stone-400">{t('week.hint')}</p>
    </div>
  );
}
