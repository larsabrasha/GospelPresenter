import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CalendarIcon, CheckIcon, ChevronDownIcon, CloseIcon } from '../ui/icons.tsx';
import { monthName } from './dashboard.ts';
import { MonthFilter } from './StartCalendar.tsx';

// Datum, the start page's filter by date (docs/planning.md, "One list"; Lars, 2026-11-30, variant A of a mockup, in a
// dropdown): the chip says what it has chosen, the month or a day in it, with ✕ to take it away, and opens a month
// under itself to choose from, which a choice closes. The filter chips' look is here, for the other chips too.

/** A filter chip, as Gmail's and Material's: white with a hairline while off, light blue while on. */
export const CHIP = 'shrink-0 h-8 touch:h-9 rounded-full text-sm inline-flex items-center gap-1.5 cursor-pointer ring-1 ring-inset';
export const CHIP_ON = 'bg-sky-500/12 ring-sky-500/40 text-sky-800 dark:bg-sky-400/18 dark:ring-sky-400/40 dark:text-sky-100';
export const CHIP_OFF = 'bg-surface ring-stone-950/12 text-stone-700 hover:bg-stone-100 dark:bg-transparent dark:ring-white/15 dark:text-stone-200 dark:hover:bg-white/[0.06]';

/** The dropdown's width, kept inside the window on a phone. */
const WIDTH = 340;

export function DateChip({
  on,
  text,
  month,
  onMonth,
  day,
  today,
  days,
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
  /** The days of the month shown that have events. */
  days: ReadonlySet<string>;
  /** A day chosen, or null for the whole month shown. */
  onPick: (day: string | null) => void;
  onClear: () => void;
}) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  // A press outside, Escape, or the page scrolling under it closes it; it stands fixed, out of the chips' scrolling row.
  useEffect(() => {
    if (!at) return;
    const inside = (e: Event) => !!box.current?.contains(e.target as Node) || !!button.current?.contains(e.target as Node);
    const press = (e: PointerEvent) => !inside(e) && setAt(null);
    const scroll = (e: Event) => !inside(e) && setAt(null);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setAt(null);
      button.current?.focus();
    };
    const resize = () => setAt(null);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', resize);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, innerWidth - WIDTH - 8)) });
  };
  const pick = (d: string | null) => {
    onPick(d);
    setAt(null);
  };

  return (
    <span className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
      <AppButton
        variant="plain"
        ref={button}
        aria-haspopup="dialog"
        aria-expanded={!!at}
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
      {at && (
        <div ref={box} role="dialog" aria-label={t('start.pickDay')} className="fixed z-50 p-3 space-y-2 rounded-2xl bg-white dark:bg-raised shadow-xl ring-1 ring-black/5 dark:ring-white/10 text-stone-900 dark:text-stone-100" style={{ top: at.top, left: at.left, width: WIDTH, maxWidth: 'calc(100vw - 16px)' }}>
          <MonthFilter month={month} onMonth={onMonth} day={day} onDay={pick} today={today} days={days} />
          <AppButton variant="plain" className="w-full h-10 rounded-full text-[15px] cursor-pointer text-sky-600 dark:text-sky-400 hover:bg-sky-500/10" onClick={() => pick(null)}>
            {t('start.wholeMonth', { month: monthName(month, today) })}
          </AppButton>
        </div>
      )}
    </span>
  );
}
