import { useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { POPOVER, usePopover } from '../../ui/filterChip.ts';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '../../ui/icons.tsx';
import { BAR_ICON } from '../../ui/ViewPicker.tsx';
import { MonthFilter } from '../StartCalendar.tsx';
import { calendarList, CALENDAR_READS } from './data.ts';
import { addDays, weekNumber } from './week.ts';

// Vecka's heading (WeekView.tsx, WeekPhone.tsx): the week's number and its days, a month to pick a day from under it,
// and ‹ Idag › at the right.

// ‹ Idag › in one capsule, as the start page's search and ⋯ (Lars, 2026-12-07), as tall as it.
// 44 px on a touch screen, as the bar's controls above it (Lars, 2026-12-12).
const PART = 'h-8 touch:h-11 grid place-items-center cursor-pointer hover:bg-stone-300/70 dark:hover:bg-raised-2';
const DIVIDER = <span aria-hidden="true" className="w-px h-4 bg-stone-400/40 dark:bg-white/15" />;
const shortDate = (iso: string, withYear = false) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });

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
 * One row (Lars, 2026-11-30: the calendar first): the week's number with its days under it, and ‹ Idag › in a capsule at the right.
 * Idag goes to today, not only its week: a phone's day picked in this week moved to today too (Lars, 2026-12-12).
 */
export function WeekNav({ week, today, onWeek, onDay }: { week: string; today: string; onWeek: (monday: string) => void; onDay: (day: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 px-2">
      <WeekTitle week={week} today={today} onDay={onDay} />
      <div className="shrink-0 flex items-center gap-1.5">
        <span className="flex items-center rounded-full bg-stone-200/80 dark:bg-raised">
          <AppButton variant="plain" className={`${PART} w-10 touch:w-12 rounded-l-full`} aria-label={t('week.prev')} title={t('week.prev')} onClick={() => onWeek(addDays(week, -7))}>
            <ChevronLeftIcon className={BAR_ICON} />
          </AppButton>
          {DIVIDER}
          <AppButton variant="plain" className={`${PART} px-3.5 text-sm`} onClick={() => onDay(today)}>
            {t('presentations.today')}
          </AppButton>
          {DIVIDER}
          <AppButton variant="plain" className={`${PART} w-10 touch:w-12 rounded-r-full`} aria-label={t('week.next')} title={t('week.next')} onClick={() => onWeek(addDays(week, 7))}>
            <ChevronRightIcon className={BAR_ICON} />
          </AppButton>
        </span>
      </div>
    </div>
  );
}
