import { useDataReading } from '../db/react.tsx';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CHIP, CHIP_OFF, CHIP_ON, POPOVER, usePopover } from '../ui/filterChip.ts';
import { CalendarIcon, CheckIcon, ChevronDownIcon, CloseIcon } from '../ui/icons.tsx';
import { calendarList, CALENDAR_READS, type ListRow } from './calendar/data.ts';
import { monthName } from './dashboard.ts';
import { MonthFilter } from './StartCalendar.tsx';

// Datum, the start page's filter by date (docs/planning.md, "One list"; Lars, 2026-11-30, variant A of a mockup, in a
// dropdown): the chip says what it has chosen, the month or a day in it, with ✕ to take it away, and opens a month
// under itself to choose from, which a choice closes.

export function DateChip({
  on,
  text,
  month,
  onMonth,
  day,
  today,
  keep,
  onPick,
  onClear,
}: {
  on: boolean;
  /** What is chosen, while on. */
  text: string;
  month: string;
  onMonth: (month: string) => void;
  day: string | null;
  today: string;
  /** Whether an event counts for the month's dots: the filters other than the day let it through. */
  keep: (e: ListRow) => boolean;
  /** A day chosen, or null for the whole month shown. */
  onPick: (day: string | null) => void;
  onClear: () => void;
}) {
  const { open, toggle, close, button, box, style } = usePopover(340);
  const pick = (d: string | null) => {
    onPick(d);
    close();
  };

  return (
    <span className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
      <AppButton
        variant="plain"
        ref={button}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={on}
        aria-label={t('start.pickDay')}
        title={on ? text : undefined}
        className={`h-full inline-flex items-center gap-1.5 cursor-pointer pl-3.5 ${on ? 'pr-1' : 'pr-3'}`}
        onClick={toggle}
      >
        {on ? <CheckIcon className="size-4" /> : <CalendarIcon className="size-4" />}
        {on ? text : t('start.pickDay')}
        {!on && <ChevronDownIcon className="size-3.5 opacity-70" />}
      </AppButton>
      {on && (
        <AppButton variant="plain" aria-label={t('start.clearDate')} title={t('start.clearDate')} className="size-6 mr-1 grid place-items-center rounded-full cursor-pointer hover:bg-sky-500/15" onClick={onClear}>
          <CloseIcon className="size-3.5" />
        </AppButton>
      )}
      {open && (
        <div ref={box} role="dialog" aria-label={t('start.pickDay')} className={POPOVER} style={style}>
          <MonthDays month={month} onMonth={onMonth} day={day} onDay={pick} today={today} keep={keep} />
          <AppButton variant="plain" className="w-full h-10 rounded-full text-[15px] cursor-pointer text-sky-600 dark:text-sky-400 hover:bg-sky-500/10" onClick={() => pick(null)}>
            {t('start.wholeMonth', { month: monthName(month, today) })}
          </AppButton>
        </div>
      )}
    </span>
  );
}

/**
 * The month in the dropdown, its days with an event marked: the month's events read only while it is open, not on
 * every change to the start page (2026-12-09).
 */
function MonthDays({ keep, ...props }: Omit<Parameters<typeof MonthFilter>[0], 'days'> & { keep: (e: ListRow) => boolean }) {
  const rows = useDataReading((db) => calendarList(db, { month: props.month }), [props.month], CALENDAR_READS);
  const days = new Set((rows ?? []).filter(keep).map((e) => e.date ?? ''));
  return <MonthFilter {...props} days={days} />;
}
