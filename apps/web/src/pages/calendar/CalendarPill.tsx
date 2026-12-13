import type { ReactNode } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Dropdown, MENU_ITEM } from '../../ui/Dropdown.tsx';
import { TICK_ROW } from '../../ui/filterChip.ts';
import { CheckIcon, ChevronDownIcon } from '../../ui/icons.tsx';
import { calendars as calendarsView, calendarSubscriptions, CALENDAR_READS, type Calendar } from './data.ts';
import { toneOf } from './tones.ts';

// An event's calendar (docs/calendars.md; Lars, 2026-12-07): a chip first among those under its title, the calendar's
// colour and name, opening the church's calendars as Intern and Publik open their two. Nothing of it shows while the
// church has one calendar.

/** The church's calendars in their order, undefined while read. */
export const useCalendars = () => useDataReading(calendarsView, [], CALENDAR_READS);

/**
 * The start page's calendars (its filter, its colours): the church's, then those it subscribes to (docs/calendars.md,
 * "Subscriptions"), undefined while read.
 */
export const useStartCalendars = () =>
  useDataReading(
    async (db): Promise<Calendar[]> => {
      const [own, subscribed] = await Promise.all([calendarsView(db), calendarSubscriptions(db, '')]);
      return [...own, ...subscribed.map(({ id, name, color, events }) => ({ id, name, color, events, subscribed: true }))];
    },
    [],
    CALENDAR_READS,
  );

/** Whether the calendars show: only with two or more (docs/calendars.md, "Always one at least"). */
export const calendarsShown = (list: Calendar[] | undefined): list is Calendar[] => !!list && list.length > 1;

/** The calendar `id` names among `list`, the first when it names none there (as the core resolves one). */
export const calendarOf = (list: Calendar[], id: string | null | undefined): Calendar | undefined => list.find((c) => c.id === id) ?? list[0];

/**
 * A calendar's colour as a thin, rounded bar, as Apple's Calendar marks an event in its list: beside the date of a row
 * of Lista and Tabell (Lars, 2026-12-10, from a mockup, in place of a tint over the whole row).
 */
export function CalendarBar({ color, className }: { color: number; className: string }) {
  return <span aria-hidden data-testid="calendar-bar" className={`shrink-0 w-[3px] rounded-full ${toneOf(color).dot} ${className}`} />;
}

/** A calendar's colour as a dot. */
export function CalendarDot({ color, className = 'size-2.5' }: { color: number; className?: string }) {
  return <span aria-hidden className={`shrink-0 rounded-full ${toneOf(color).dot} ${className}`} />;
}

/**
 * A row's title with its calendar's colour before it (Händelsemallar); the calendar named after the title for
 * screen readers, so a row is still found by the title it starts with. The title alone without one.
 */
export function TitleWithCalendar({ title, calendar }: { title: ReactNode; calendar: Calendar | undefined }) {
  if (!calendar) return <>{title}</>;
  return (
    <>
      <span aria-hidden title={calendar.name} className={`inline-block align-middle size-2.5 mr-2 -mt-0.5 rounded-full ${toneOf(calendar.color).dot}`} />
      {title}
      <span className="sr-only">{`, ${calendar.name}`}</span>
    </>
  );
}

/** The calendars as boxes to tick, each in its colour, as Vecka's rooms are: the start page's Kalendrar. */
export function CalendarTicks({ calendars, isOn, onFlip }: { calendars: Calendar[]; isOn: (id: string) => boolean; onFlip: (id: string) => void }) {
  return (
    <ul aria-label={t('calendars.title')} className="space-y-0.5">
      {calendars.map((c) => (
        <li key={c.id}>
          <label className={TICK_ROW}>
            <input type="checkbox" className="size-4 cursor-pointer" style={{ accentColor: toneOf(c.color).accent }} checked={isOn(c.id)} onChange={() => onFlip(c.id)} />
            <span className="truncate">{c.name}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** The church's calendars as a menu's choices, each its dot and name, a tick on `chosen`; a word on where they are kept. */
export function CalendarChoices({ list, chosen, onChoose }: { list: Calendar[]; chosen: string | undefined; onChoose: (id: string) => void }) {
  return (
    <>
      {list.map((c) => (
        <AppButton key={c.id} variant="plain" role="menuitemradio" aria-checked={c.id === chosen} className={`${MENU_ITEM} rounded-lg px-3!`} onClick={() => onChoose(c.id)}>
          <CalendarDot color={c.color} />
          <span className="flex-1 min-w-0 truncate">{c.name}</span>
          {c.id === chosen && <CheckIcon className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />}
        </AppButton>
      ))}
      <p className="mt-1 px-3 pt-2 pb-1 border-t-[0.5px] border-separator text-xs text-stone-500 dark:text-stone-400">{t('event.calendarsHint')}</p>
    </>
  );
}

/** The chip of event `eventId`'s calendar, `calendarId`; nothing while the church has one. */
export function CalendarPill({ eventId, calendarId }: { eventId: string; calendarId: string }) {
  const db = useDb();
  const trySave = useTrySave();
  const list = useCalendars();
  if (!calendarsShown(list)) return null;
  const chosen = calendarOf(list, calendarId)!;
  return (
    <Dropdown
      menuClassName="w-64 p-1.5 rounded-xl!"
      button={{
        'aria-label': t('event.calendarOf', { name: chosen.name }),
        className:
          'h-8 touch:h-9 px-3 max-w-full rounded-full text-sm inline-flex items-center gap-1.5 border-[0.5px] border-stone-300 dark:border-stone-600 bg-surface hover:bg-raised dark:hover:bg-raised-2 cursor-pointer',
      }}
      trigger={
        <>
          <CalendarDot color={chosen.color} />
          <span className="truncate">{chosen.name}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
        </>
      }
    >
      <CalendarChoices list={list} chosen={chosen.id} onChoose={(id) => void trySave(db.mutate('updateEvent', { id: eventId, calendarId: id, at: Date.now() }))} />
    </Dropdown>
  );
}
