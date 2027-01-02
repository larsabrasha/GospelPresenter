import { memo, useMemo, type HTMLAttributes, type ReactNode } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useGrowing } from '../../ui/growing.ts';
import { SMALL_ACTION } from '../../ui/Group.tsx';
import { DesktopIcon, GlobeIcon } from '../../ui/icons.tsx';
import { ListLinkRow, ListSection } from '../../ui/List.tsx';
import { useRovingList } from '../../ui/listNav.ts';
import { href } from '../../ui/router.ts';
import { fullDate } from '../dashboard.ts';
import { DateTile, withToday } from '../StartRows.tsx';
import { CalendarBar, calendarOf, calendarsShown, useStartCalendars } from './CalendarPill.tsx';
import { calendarList, whenText, type Calendar, type ListRow } from './data.ts';
import { EarlierCount, EarlierTop, FoundHeading, TodayLine } from './EarlierRows.tsx';
import { byWeek, earlierTitle, groupTitle, listed, type Listing } from './week.ts';
import { useRentals } from './Rentals.tsx';
import { useEarlier, usePastRead, type Past } from './usePast.ts';

// The start page's rows (docs/planning.md, "One list"): each an event, its tile, its title, when and where and the
// first filled fields. A tap opens the event; the button at its end goes straight to its presentation, when it has one
// (Lars, 2026-12-10: a row opens presentations, it makes none; the event's Program does).

/**
 * The way from an event to its presentation, Presentation, when it has one; nothing when it has none. The word only
 * from a tablet's width; on a phone the icon, named for screen readers. 44 px to a press, drawn smaller (issue 84): out to
 * the card's edge at the right, and not over the row's own link, which ends 8 px in under it. In Tabell
 * (`inTable`) 36, as its rows are that close.
 */
export function PresentationButton({ e, inTable }: { e: Pick<ListRow, 'presentation'>; inTable?: boolean }) {
  const p = e.presentation;
  if (!p) return null;
  return (
    <AppButton variant="plain" href={href({ page: 'presentation', id: p.id })} aria-label={t('calendar.openPresentation', { name: p.name })} title={p.name} className={`${SMALL_ACTION} relative before:absolute ${inTable ? 'before:inset-x-0 before:-inset-y-1 touch:before:inset-y-0' : 'before:left-2 before:-right-3 before:-inset-y-2 touch:before:-inset-y-1'}`}>
      <DesktopIcon className="size-3.5" />
      <span className="max-sm:hidden">{t('start.presentation')}</span>
    </AppButton>
  );
}

/**
 * An event as a row of the start page's lists; `live` when it is the presentation this window presents. Memoised, with
 * its place in the roving list as plain values, so a list that changed in one row draws that row only (2026-12-09).
 */
const EventRow = memo(function EventRow({ e, today, live, index, stop, onStop, rentals, calendar, past }: { e: ListRow; today: string; live: boolean; index: number; stop: boolean; onStop: (i: number) => void; rentals: boolean; calendar: Calendar | undefined; past?: boolean }) {
  // A rental's renter where another event has its first fields (Rentals.tsx), while the church has rentals on.
  // A subscribed calendar's event names its calendar there: it has no fields, and opens nothing (docs/calendars.md).
  const who = e.subscribed ? (calendar?.name ?? '') : rentals && e.renter !== null ? e.renter || t('rental.title') : e.filled.map((f) => `${f.name}: ${f.text}`).join(' · ');
  const nav: HTMLAttributes<HTMLAnchorElement> & { 'data-nav-index': number; 'data-event': string } = { 'data-nav-index': index, 'data-event': e.id, tabIndex: stop ? 0 : -1, onFocus: () => onStop(index) };
  return (
    <ListLinkRow
      href={e.subscribed ? undefined : href({ page: 'event', id: e.id })}
      start={
        <>
          <DateTile date={e.date} month={false} past={past} />
          {calendar && <CalendarBar color={calendar.color} className="h-9" />}
        </>
      }
      title={
        <>
          {e.title || <span className="text-stone-400">{t('calendar.untitled')}</span>}
          {/* The colour's calendar for a screen reader, after the title the row is found by. */}
          {calendar && <span className="sr-only">{`, ${calendar.name}`}</span>}
        </>
      }
      subtitle={withToday(e.date === today, whenText(e), e.where, who)}
      subtitleTitle={e.date ? fullDate(e.date) : undefined}
      nav={nav}
      end={
        <span className="flex items-center gap-1.5 shrink-0">
          {/* A small red dot, as Music marks what plays in a list: the card "Visas just nu" above says it. */}
          {live && <span role="img" aria-label={t('presentations.live')} title={t('presentations.live')} className="size-2 rounded-full bg-red-500" />}
          {/* A globe on what the public calendar shows (VisibilityPill); the internal ones, most, carry nothing. */}
          {e.visibility === 'shown' && (
            <span role="img" aria-label={t('event.publicShort')} title={t('event.publicShort')}>
              <GlobeIcon className="size-4 text-stone-400 dark:text-stone-500" />
            </span>
          )}
        </span>
      }
      after={<PresentationButton e={e} />}
    />
  );
});

/**
 * Events a list per week (Lars, 2026-12-10: activities come back week by week; per month before), ↑ ↓ Home End
 * running through them as one list; drawn from the top as far as it is seen
 * (useGrowing), the rest as the page scrolls to them. Over them, asked for by Visa tidigare, the weeks that have been
 * (`past`, those `keep` lets through; usePast.ts), all of them drawn and outside that reckoning, which counts from the
 * first week on. What a search finds (`listing`) has what is to come first, then what has been, each under its heading.
 * `empty` stands in place of the rows when there are none, told whether the past is shown.
 */
export function EventList({ rows: all, listing, today, liveId, past, keep, empty, nothingAhead }: { rows: ListRow[]; listing: Listing; today: string; liveId?: string; past: Past; keep: (row: ListRow) => boolean; empty: (open: boolean) => ReactNode; nothingAhead: boolean }) {
  const { rows, pastFrom } = useMemo(() => listed(all, today, listing), [all, today, listing]);
  // Each row in its calendar's colour while the church has two or more (docs/calendars.md). No row before the calendars
  // are read: a bar coming after them moved every title aside (Lars, 2026-12-11).
  const allCalendars = useStartCalendars();
  const calendars = calendarsShown(allCalendars) ? allCalendars : undefined;
  const earlier = useEarlier(past, usePastRead(past, today, calendarList), keep, !rows.length);
  // Nor any before the past gone back to is read: it would come in over them, the page already in its place.
  const ready = !!allCalendars && !earlier.waiting;
  const { shown, list, room } = useGrowing<HTMLDivElement>(ready ? rows.length : 0);
  const roving = useRovingList(shown, 'vertical', earlier.count);
  const rentals = useRentals().on;
  /** The weeks' sections, their rows numbered from `first` on. */
  const sections = (of: { monday: string; rows: ListRow[] }[], first: number, been?: boolean) => {
    const starts = of.map((_, i) => of.slice(0, i).reduce((n, w) => n + w.rows.length, first));
    return of.map((w, wi) => (
      <div key={w.monday} data-earlier-week={been ? '' : undefined}>
        <ListSection title={been ? earlierTitle(w.monday, today) : groupTitle(w.monday, today)}>
          {w.rows.map((e, i) => (
            <EventRow key={e.id} e={e} today={today} live={!!e.presentation && e.presentation.id === liveId} index={starts[wi]! + i} stop={starts[wi]! + i === roving.stop} onStop={roving.setStop} rentals={rentals} calendar={calendars && calendarOf(calendars, e.calendarId)} past={been} />
          ))}
        </ListSection>
      </div>
    ));
  };
  // Where nothing is planned ahead the button is beside Ny händelse instead, until it is pressed (Presentations.tsx).
  const withTop = past.offered && ready && (earlier.open || !nothingAhead);
  return (
    <div ref={earlier.root} onKeyDown={roving.onKeyDown}>
      <EarlierCount earlier={earlier} />
      {withTop && (
        <div className="px-2 mb-4">
          <EarlierTop earlier={earlier} />
        </div>
      )}
      {ready && earlier.count > 0 && (
        <>
          <div className="space-y-5">{sections(earlier.weeks, -earlier.count, true)}</div>
          <div className="my-4">
            <TodayLine onHide={earlier.hide} />
          </div>
        </>
      )}
      <div data-from-today="">
        <div ref={list} className="space-y-5">
          {listing === 'found' && shown > 0 && pastFrom > 0 && <FoundHeading />}
          {sections(byWeek(rows.slice(0, Math.min(shown, pastFrom))), 0)}
          {shown > pastFrom && <FoundHeading past />}
          {sections(byWeek(rows.slice(pastFrom, shown)), pastFrom, true)}
        </div>
        <div ref={room} aria-hidden="true" />
        {ready && !rows.length && empty(earlier.open)}
      </div>
      <div ref={earlier.room} style={{ height: earlier.roomAtStart }} aria-hidden="true" />
    </div>
  );
}
