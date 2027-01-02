import { useLayoutEffect, useRef } from 'react';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CARD } from '../../ui/List.tsx';
import { StickyBar } from '../../ui/PageContainer.tsx';
import { cameBack } from '../../ui/cameBack.ts';
import { TRACK, useSwipe } from '../../ui/swipe.ts';
import type { EventRow } from './data.ts';
import { AllDay, DayColumn, HourLabels, type Look } from './WeekDay.tsx';
import { WeekNav } from './WeekNav.tsx';
import { addDays, dayOf, mondayOf, morningOf, weekday, weekdayColour, weekDays, type Day } from './week.ts';

// Vecka on a phone (docs/planning.md, "Vecka"): the week as a strip of days, the day picked under it, as iOS's Calendar
// shows them. Both are swiped (Lars, 2026-12-10, as iOS's): the strip to the week before or after, the same weekday
// picked in it, the day to the day before or after, into the next week from its last; the finger takes them along, so
// the next week or day is seen as it comes (ui/swipe.ts). The week and its strip stay at the top while the day scrolls.

const longDate = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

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

/** A week's seven days, `date` picked; the one seen is a group named for it, those beside it out of reach until swiped in. */
function Strip({ week, date, today, seen, days, look, onDay }: { week: string; date: string; today: string; seen: boolean; days: (d: string) => Day; look: Look; onDay: (d: string) => void }) {
  return (
    <div role={seen ? 'group' : undefined} aria-label={seen ? t('week.days') : undefined} inert={!seen} className="grid grid-cols-7 gap-0.5">
      {weekDays(week).map((d) => (
        <AppButton key={d} variant="plain" aria-pressed={d === date} aria-label={longDate(d)} className="h-16 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer" onClick={() => onDay(d)}>
          <span className={`text-xs ${weekdayColour(d)}`}>{weekday(d)}</span>
          <span className={`size-8 rounded-full grid place-items-center text-base font-semibold ${d === date ? (d === today ? 'bg-sky-500 text-white' : 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900') : d === today ? 'text-sky-600 dark:text-sky-400' : ''}`}>{Number(d.slice(8))}</span>
          <Dots day={days(d)} look={look} />
        </AppButton>
      ))}
    </div>
  );
}

export function WeekPhone({ rows, date, onDate, onWeek, today, hidden, look, now, onSlot }: {
  rows: EventRow[];
  /** The day shown, its week with it. */
  date: string;
  onDate: (day: string) => void;
  onWeek: (monday: string) => void;
  today: string;
  hidden: ReadonlySet<string>;
  look: Look;
  /** The minute of the day now, for today's red line. */
  now: number;
  onSlot: (date: string, time: string) => void;
}) {
  const week = mondayOf(date);
  const days = (d: string) => dayOf(rows, d, hidden);
  const weeks = [-7, 0, 7].map((by) => addDays(week, by));
  // The whole day, 00–24, the page scrolled to the morning of the three weeks the rows hold as Vecka opens, under the
  // strip (Lars, 2026-12-13, as iOS's Calendar); not when coming back, which keeps its place (keepScroll.ts).
  const root = useRef<HTMLDivElement>(null);
  const morning = useRef<HTMLDivElement>(null);
  const hour = morningOf(weeks.flatMap(weekDays).map(days));
  useLayoutEffect(() => {
    const anchor = morning.current;
    const bar = root.current?.firstElementChild;
    let scroller = root.current?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    if (!anchor || !bar || !scroller || cameBack()) return;
    scroller.scrollTop += anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top - bar.getBoundingClientRect().height - 8;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as Vecka opens; a day swiped to keeps the place.
  }, []);
  /** To a day, its week shown with it. */
  const go = onDate;
  const { track: weekTrack, area: weekArea } = useSwipe((by) => go(addDays(date, 7 * by)));
  const { track: dayTrack, area: dayArea } = useSwipe((by) => go(addDays(date, by)));
  // Out to the screen's edges (the column's `p-3`), as a page slides in from the edge.
  const edge = '-mx-3 px-3';
  return (
    <div ref={root} className="space-y-3">
      {/* The week and its days stay at the top while the day's hours scroll under them (Lars, 2026-12-10), as iOS's
          Calendar keeps its strip of days. */}
      <StickyBar>
        <div className="space-y-3">
          <WeekNav week={week} today={today} onWeek={onWeek} onDay={go} />
          <div {...weekArea} className={`${weekArea.className} ${edge}`}>
            {/* Keyed by their Monday, so the week swiped in keeps its place in the page, drawn as it was. */}
            <div ref={weekTrack} {...TRACK}>
              {weeks.map((monday, i) => (
                <Strip key={monday} week={monday} date={addDays(date, 7 * (i - 1))} today={today} seen={i === 1} days={days} look={look} onDay={go} />
              ))}
            </div>
          </div>
        </div>
      </StickyBar>
      <div {...dayArea} className={`${dayArea.className} ${edge}`}>
        <div ref={dayTrack} {...TRACK}>
          {[-1, 0, 1].map((by) => {
            const d = addDays(date, by);
            const day = days(d);
            return (
              <section key={d} aria-label={longDate(d)} inert={by !== 0} className={`${CARD} self-start`}>
                {day.allDay.length > 0 && (
                  <div className="border-b-[0.5px] border-separator">
                    <AllDay date={d} day={day} look={look} />
                  </div>
                )}
                <div className="relative grid grid-cols-[3rem_minmax(0,1fr)]">
                  {by === 0 && <div ref={morning} aria-hidden className="absolute inset-x-0 h-0" style={{ top: hour * 44 }} />}
                  <HourLabels start={0} end={24} row={44} />
                  <DayColumn date={d} day={day} look={look} start={0} end={24} row={44} now={d === today ? now : null} onSlot={onSlot} />
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
