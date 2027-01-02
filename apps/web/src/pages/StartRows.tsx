import type { Presentation } from '@gp/core';
import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CalendarIcon, ChevronDownIcon, ChevronRightIcon } from '../ui/icons.tsx';
import { CARD, ListLinkRow, ROW_HOVER } from '../ui/List.tsx';
import { href } from '../ui/router.ts';
import { fullDate, tileOf } from './dashboard.ts';

// The start page's rows (Lars, 2026-11-27: as a calendar): each with its date in a tile at its start, a little wider
// than tall, as a sheet of Calendar's icon on an iPhone (Lars, 2026-11-30: known from there, and the grey made the page
// grey; red was left on 2026-11-28 as it read as a holiday): white, the weekday in red capitals, today's as the rest;
// its time and place under its name, "Idag" before them on today's (Lars, 2026-11-30: a tile all red, or a circle,
// did not say it as plainly), and no number of items; what has no date folded into one row.

/**
 * The line under a row's name: "Idag" first on today's, then what is given. Not red (Lars, 2026-11-30: red is "Visas
 * just nu"'s); a small blue badge, as a label, so today's rows are found down the list (Lars, 2026-12-13, variant B of
 * a mockup; before, only darker and bolder than the time).
 */
export function withToday(isToday: boolean, ...parts: (string | null | undefined | false)[]): ReactNode {
  const rest = parts.filter(Boolean).join(' · ');
  if (!isToday) return rest || undefined;
  return (
    <>
      <span className="inline-block px-1.5 rounded-full bg-sky-500 text-white text-[11px] font-semibold leading-[1.6] align-[1px]">{t('presentations.today')}</span>
      {rest && ` · ${rest}`}
    </>
  );
}

const TILE = 'w-12 shrink-0 rounded-lg flex flex-col items-center justify-center py-1';
const SHEET = `${TILE} bg-white dark:bg-raised ring-1 ring-inset ring-stone-950/10 dark:ring-white/10`;

/** A tile without a date: a calendar in grey on the sheet, as tall as a dated one. */
const EMPTY_TILE = `${SHEET} h-14 text-stone-400 dark:text-stone-500`;

/**
 * The weekday, the day and the month, on white; a Sunday's weekday red, as an almanac's red days, so the Sundays stand
 * out down a list (Lars, 2026-12-10: every weekday red before). `month` false under a month's heading, which says it
 * (Lista). A calendar for one without a date. `past`, what has been, without the sheet, straight on the card: its name
 * and its button are as clear as any, as it opens the same (issue 156).
 */
export function DateTile({ date, month: withMonth = true, past }: { date: string | null | undefined; month?: boolean; past?: boolean }) {
  if (!date)
    return (
      <span aria-hidden="true" className={EMPTY_TILE}>
        <CalendarIcon className="size-5" />
      </span>
    );
  const { weekday, day, month, sunday } = tileOf(date);
  return (
    <span aria-hidden="true" className={`${past ? TILE : SHEET} h-14`}>
      <span className={`text-[10px]/3.5 font-bold uppercase tracking-wide ${sunday ? 'text-red-600 dark:text-red-400' : 'text-stone-500 dark:text-stone-400'}`}>{weekday}</span>
      <span className="text-lg/5 font-semibold tabular-nums">{day}</span>
      {withMonth && <span className="text-[11px]/3.5 text-stone-500 dark:text-stone-400">{month}</span>}
    </span>
  );
}

/** A presentation: its tile, its name, and under it its time and place, "Idag" first on today's. */
function PresentationRow({ p, today, live, nav }: { p: Presentation; today: string; live: boolean; nav?: HTMLAttributes<HTMLAnchorElement> }) {
  return (
    <ListLinkRow
      href={href({ page: 'presentation', id: p.id })}
      start={<DateTile date={p.eventDate} />}
      title={p.name}
      subtitle={withToday(p.eventDate === today, p.time, p.location)}
      subtitleTitle={p.eventDate ? fullDate(p.eventDate) : undefined}
      nav={nav}
      end={
        // A small red dot, as Music marks what plays in a list: the card "Visas just nu" above says it (Lars, 2026-11-03).
        live && <span role="img" aria-label={t('presentations.live')} title={t('presentations.live')} className="shrink-0 size-2 rounded-full bg-red-500" />
      }
    />
  );
}

/**
 * What has no date, folded into one card's row, "2 utan datum" and their names, that unfolds them under it (Lars,
 * 2026-11-27: it shows, but takes no room); none, no card.
 */
export function UndatedRows({ rows, today, liveId }: { rows: Presentation[]; today: string; liveId: string | undefined }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <ul className={CARD} aria-label={t('presentations.undated')}>
      <li className={`border-b border-separator last:border-b-0 first:rounded-t-xl last:rounded-b-xl ${ROW_HOVER}`}>
        <AppButton variant="plain" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-5 py-3 text-left cursor-pointer rounded-[inherit]">
          <span aria-hidden="true" className={EMPTY_TILE}>
            <CalendarIcon className="size-5" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block truncate">{rows.length === 1 ? t('presentations.undatedOne') : t('presentations.undatedMany', { n: rows.length })}</span>
            <span className="block text-xs text-stone-400 dark:text-stone-500 truncate">{rows.map((p) => p.name).join(', ')}</span>
          </span>
          <Chevron className="size-4 shrink-0 -mr-1 text-stone-400 dark:text-stone-600" />
        </AppButton>
      </li>
      {open && rows.map((p) => <PresentationRow key={p.id} p={p} today={today} live={p.id === liveId} />)}
    </ul>
  );
}
