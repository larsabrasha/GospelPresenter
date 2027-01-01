import type { FieldEntry } from '@gp/core';
import { memo, useCallback, useMemo, useRef, type UIEvent } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useGrowing } from '../../ui/growing.ts';
import { CARD } from '../../ui/List.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href } from '../../ui/router.ts';
import { fullDate, tileOf } from '../dashboard.ts';
import { calendarTable, CALENDAR_READS, eventSuggestions, usePeople, type Calendar, type Person, type Scope, type TableData } from './data.ts';
import { CalendarBar, calendarOf, calendarsShown, useStartCalendars } from './CalendarPill.tsx';
import { PresentationButton } from './EventList.tsx';
import { byWeek, groupTitle } from './week.ts';
import { FieldEntries } from './FieldEntries.tsx';

// Tabell (docs/planning.md): the sheet the church had, a row per event and a column per task. The date and time stay
// in view as it scrolls sideways, the presentation last; a cell is edited where it is, all alike: one the event has no
// field for makes it with the first name typed, and an empty one is blank, as a sheet's (Lars, 2026-12-07).

// The columns' names kept at the top as the table scrolls (Lars, 2026-12-10), 2rem tall so a week's heading stops right
// under them; a line under each drawn as a shadow, as a collapsed table's border stays where the row was.
const TH = 'sticky top-0 z-20 h-8 text-left text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 px-2 whitespace-nowrap bg-surface shadow-[inset_0_-0.5px_0_var(--color-separator)]';
const TD = 'border-t-[0.5px] border-separator align-middle';
// A shadow at the right of the date and time that stay in view, while the table is scrolled sideways, so the columns
// are seen to pass under them (Lars, 2026-12-10, as sheets have it); the card says so with data-scrolled.
const EDGE = "after:absolute after:inset-y-0 after:left-full after:w-3 after:pointer-events-none after:bg-linear-to-r after:from-stone-950/10 dark:after:from-black/50 after:to-transparent after:opacity-0 after:transition-opacity group-data-scrolled/sheet:after:opacity-100";

/** Marks the card scrolled sideways or not, on the element itself: a scroll draws no row again. */
const markScrolled = (e: UIEvent<HTMLDivElement>) => {
  const el = e.currentTarget;
  el.toggleAttribute('data-scrolled', el.scrollLeft > 0);
};
// A week's heading kept under the columns' names while its events scroll by, the next one's covering it (Lars, 2026-12-10).
const WEEK = 'sticky top-8 z-[15] text-left text-sm/5 font-semibold text-stone-500 dark:text-stone-400 px-2 pt-5 pb-2 bg-ground shadow-[inset_0_0.5px_0_var(--color-separator),inset_0_-0.5px_0_var(--color-separator)]';

export function CalendarTable({ scope, keep, today, emptyText, emptyClassName }: { scope: Scope; keep: (row: Row) => boolean; today: string; emptyText: string; emptyClassName?: string }) {
  const db = useDb();
  const trySave = useTrySave();
  const people = usePeople();
  const all = useDataReading((d) => calendarTable(d, { ...scope, subscribed: true }), [JSON.stringify(scope)], CALENDAR_READS);
  // The rows the filters let through, and the columns those rows have: worked out again only when one of them changes,
  // the columns the same array while they are the same names, so the rows kept are not drawn again (2026-12-09).
  const rows = useMemo(() => all?.rows.filter(keep), [all, keep]);
  const names = all && rows ? all.columns.filter((c) => rows.some((r) => r.cells[c])).join('\u0000') : '';
  const columns = useMemo(() => (names ? names.split('\u0000') : []), [names]);
  const data = all && rows ? { columns, rows } : undefined;
  // Lokal, after the title, while a row shown has a room or a place (Lars, 2026-12-13), as a field's column shows.
  const where = !!rows?.some((r) => r.where);
  // Drawn from the top as far as it is seen, the rest as the page scrolls to them (useGrowing).
  const { shown, list, room } = useGrowing<HTMLTableElement>(data?.rows.length ?? 0);
  const suggestions = useDataReading(eventSuggestions, [], ['events', 'event_fields']);
  // Each row in its calendar's colour while the church has two or more, as Lista's (docs/calendars.md).
  const allCalendars = useStartCalendars();
  const calendars = calendarsShown(allCalendars) ? allCalendars : undefined;
  // The field a missing cell made, by event and name, so a second change before the table reads it again writes there
  // rather than making the field twice.
  const made = useRef(new Map<string, string>());
  const save = useCallback(
    (eventId: string, name: string, cellId: string | undefined, entries: FieldEntry[]) => {
      const key = `${eventId}\u0000${name}`;
      const id = cellId ?? made.current.get(key);
      if (id) return trySave(db.mutate('updateEventField', { id, entries }));
      const fresh = newId();
      made.current.set(key, fresh);
      return trySave(db.mutate('addEventField', { id: fresh, eventId, name, entries })).then((ok) => {
        if (!ok) made.current.delete(key);
        return ok;
      });
    },
    [db, trySave],
  );
  // The rows wait for the calendars too, so each is drawn in its colour at once, not white first (Lars, 2026-12-10).
  if (!data || !allCalendars) return <div className={CARD}><div className="loading-line px-4 py-3 text-stone-400">{loadingText()}</div></div>;
  // Nothing to show: the text in the page's reading column, where Lista has it (Lars, 2026-12-07), not the table's width.
  if (!data.rows.length)
    return (
      <div className={emptyClassName}>
        <p className="px-5 text-sm text-stone-400">{emptyText}</p>
      </div>
    );
  // A sheet's frozen panes (Lars, 2026-12-10: the columns' names kept in view): the card fills the page's height left
  // and scrolls both ways itself, as a sticky row cannot stay at the page's top inside a box that scrolls sideways.
  return (
    <div className="min-h-0 flex flex-col">
      {/* Each axis on its own: CARD's overflow-hidden wins over the shorthand overflow-auto, and the card scrolled for
          no wheel (2026-12-10). */}
      <div className={`${CARD} group/sheet min-h-0 overflow-x-auto overflow-y-auto`} onScroll={markScrolled}>
        <table ref={list} className="w-full text-sm border-collapse" style={{ minWidth: `${28 + (data.columns.length + (where ? 1 : 0)) * 10}rem` }}>
          <thead>
            <tr>
              <th className={`${TH} left-0 z-30 ${EDGE}`}>{t('calendar.column.when')}</th>
              <th className={TH}>{t('calendar.column.title')}</th>
              {where && <th className={TH}>{t('calendar.column.where')}</th>}
              {data.columns.map((c) => (
                <th key={c} className={TH}>
                  {c}
                </th>
              ))}
              <th className={TH}>{t('calendar.column.screen')}</th>
            </tr>
          </thead>
          {/* By week, as Lista (Lars, 2026-12-10): a row of the week's heading, kept at the left as the table
              scrolls sideways, over the week's events. */}
          {byWeek(data.rows.slice(0, shown)).map((w) => (
            <tbody key={w.monday}>
              <tr>
                <th scope="rowgroup" colSpan={data.columns.length + 3 + (where ? 1 : 0)} className={WEEK}>
                  <span className="sticky left-2">{groupTitle(w.monday, today)}</span>
                </th>
              </tr>
              {w.rows.map((e) => (
                <TableRow key={e.id} e={e} columns={data.columns} where={where} today={today} people={people} texts={suggestions?.texts} onSave={save} calendar={calendars && calendarOf(calendars, e.calendarId)} />
              ))}
            </tbody>
          ))}
        </table>
        <div ref={room} aria-hidden="true" />
      </div>
    </div>
  );
}

type Row = TableData['rows'][number];

/**
 * An event as a row of Tabell: its date and time, its title, a cell per column, its presentation last. Memoised, so a
 * change synced to one event, or a filter that keeps the rest, draws no other row again (2026-12-09).
 */
const TableRow = memo(function TableRow({ e, columns, where, today, people, texts, onSave, calendar }: { e: Row; columns: string[]; where: boolean; today: string; people: Person[]; texts: Record<string, string[]> | undefined; onSave: (eventId: string, name: string, cellId: string | undefined, entries: FieldEntry[]) => Promise<boolean>; calendar: Calendar | undefined }) {
  const tile = e.date ? tileOf(e.date) : null;
  // A subscribed calendar's event opens nothing (docs/calendars.md).
  const Cell = (e.subscribed ? 'span' : 'a') as 'a';
  const link = e.subscribed ? {} : { href: href({ page: 'event', id: e.id }) };
  const hover = e.subscribed ? '' : 'hover:text-sky-600';
  // The whole row lightly tinted under the mouse, as a sheet's row, so the event is followed across its columns (Lars,
  // 2026-12-13); an image over each cell's colour, so the sticky date's own white stays under it.
  return (
    <tr className="hover:[&>td]:bg-[linear-gradient(rgb(0_0_0/0.025),rgb(0_0_0/0.025))] dark:hover:[&>td]:bg-[linear-gradient(rgb(255_255_255/0.03),rgb(255_255_255/0.03))]">
      <td className={`${TD} sticky left-0 z-10 bg-surface ${EDGE}`}>
        <Cell {...link} title={e.date ? fullDate(e.date) : undefined} className={`block px-2 py-2 whitespace-nowrap tabular-nums no-underline text-inherit ${hover}`}>
          {/* In columns of their own widths, so the days, the months and the times line up row under row
              (Lars, 2026-12-07): the weekday, a Sunday's red as Lista's (Lars, 2026-12-10), the day's number to the
              right, the month, the time; before them the calendar's bar, as Lista's. */}
          {calendar && <CalendarBar color={calendar.color} className="inline-block h-3.5 mr-2 align-[-2px]" />}
          <span className={`inline-block w-9 text-[11px] font-semibold uppercase ${tile?.sunday ? 'text-red-600 dark:text-red-400' : 'text-stone-500 dark:text-stone-400'}`}>{tile?.weekday}</span>
          <span className="inline-block w-[2ch] text-right">{tile?.day}</span>{' '}
          <span className="inline-block min-w-[4.5ch]">
            {tile?.month}
            {e.date && e.date.slice(0, 4) !== today.slice(0, 4) ? ` ${e.date.slice(0, 4)}` : ''}
          </span>
          <span className="text-stone-400 ml-2">{e.time ?? t('event.allDay')}</span>
        </Cell>
      </td>
      <td className={TD}>
        <Cell {...link} className={`block px-2 py-2 font-medium no-underline text-inherit min-w-40 ${hover}`}>
          {e.title || <span className="text-stone-400 font-normal">{t('calendar.untitled')}</span>}
          {calendar && <span className="sr-only">{`, ${calendar.name}`}</span>}
        </Cell>
      </td>
      {where && (
        <td className={TD}>
          <Cell {...link} className={`block px-2 py-2 no-underline text-inherit min-w-32 max-w-60 truncate ${hover}`} title={e.where ?? undefined}>
            {e.where}
          </Cell>
        </td>
      )}
      {/* A subscribed calendar's event has no fields to write in (docs/calendars.md). */}
      {e.subscribed && columns.map((c) => <td key={c} className={TD} />)}
      {!e.subscribed && columns.map((c) => {
        const cell = e.cells[c];
        const label = `${c}, ${e.title || t('calendar.untitled')}`;
        // One element whether the event has the field or not, so the focus stays as the first name typed
        // makes the field (Lars, 2026-12-07: every cell alike, no + where it is missing, no dash where empty).
        // The whole cell is where one writes, as a sheet's (Lars, 2026-12-08: an empty cell did not show it could
        // be written in): a click anywhere in it but on a chip goes to its field, hovered it lightens, and
        // written in it has a sheet's frame.
        return (
          <td
            key={c}
            className={`${TD} px-2 min-w-40 cursor-text hover:bg-stone-100/70 dark:hover:bg-white/[0.04] focus-within:bg-surface focus-within:shadow-[inset_0_0_0_2px] focus-within:shadow-sky-500`}
            onClick={(ev) => {
              if (!(ev.target as HTMLElement).closest('a, button, input')) ev.currentTarget.querySelector('input')?.focus();
            }}
          >
            <FieldEntries
              compact
              label={label}
              entries={cell?.entries ?? []}
              people={people}
              texts={texts?.[c] ?? []}
              onChange={(entries) => onSave(e.id, c, cell?.id, entries)}
            />
          </td>
        );
      })}
      {/* The last column (Lars, 2026-12-07: the fields first, where the planning is), at its start as the
          fields' chips are (Lars, 2026-11-30). */}
      <td className={`${TD} px-2`}>
        <PresentationButton e={e} inTable />
      </td>
    </tr>
  );
});
