import type { HTMLAttributes } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { SMALL_ACTION } from '../../ui/Group.tsx';
import { DesktopIcon, GlobeIcon, PlusIcon } from '../../ui/icons.tsx';
import { ListLinkRow, ListSection } from '../../ui/List.tsx';
import { useRovingList } from '../../ui/listNav.ts';
import { href } from '../../ui/router.ts';
import { fullDate, monthTitle } from '../dashboard.ts';
import { DateTile, withToday } from '../StartRows.tsx';
import { calendarOf, calendarsShown, TitleWithCalendar, useCalendars } from './CalendarPill.tsx';
import { whenText, type Calendar, type ListRow } from './data.ts';
import { useNewPresentationFor } from './NewPresentationFor.tsx';
import { useRentals } from './Rentals.tsx';

// The start page's rows (docs/planning.md, "One list"): each an event, its tile, its title, when and where and the
// first filled fields. A tap opens the event; the button at its end goes straight to its
// presentation, made first when it has none, so a Sunday is one tap (Lars, 2026-11-28).

/**
 * The way from an event to its presentation: Presentation when it has one, + Presentation to make one with the event's
 * title, from a template picked when there are any, and open it. The word only from a tablet's width; on a phone the
 * icon, named for screen readers.
 */
export function PresentationButton({ e }: { e: Pick<ListRow, 'id' | 'title' | 'presentation'> }) {
  const { start, picker } = useNewPresentationFor(e);
  const p = e.presentation;
  if (p)
    return (
      <AppButton variant="plain" href={href({ page: 'presentation', id: p.id })} aria-label={t('calendar.openPresentation', { name: p.name })} title={p.name} className={SMALL_ACTION}>
        <DesktopIcon className="size-3.5" />
        <span className="max-sm:hidden">{t('start.presentation')}</span>
      </AppButton>
    );
  return (
    <>
      <AppButton variant="plain" aria-label={t('start.createFor', { title: e.title || t('calendar.untitled') })} title={t('event.createPresentation')} className={`${SMALL_ACTION} opacity-70 hover:opacity-100`} onClick={start}>
        <PlusIcon className="size-3.5" />
        <span className="max-sm:hidden">{t('start.presentation')}</span>
      </AppButton>
      {picker}
    </>
  );
}

/** An event as a row of the start page's lists; `liveId` is the presentation this window presents. */
function EventRow({ e, today, liveId, nav, rentals, calendar }: { e: ListRow; today: string; liveId?: string; nav?: HTMLAttributes<HTMLAnchorElement>; rentals: boolean; calendar?: Calendar }) {
  // A rental's renter where another event has its first fields (Rentals.tsx), while the church has rentals on.
  const who = rentals && e.renter !== null ? e.renter || t('rental.title') : e.filled.map((f) => `${f.name}: ${f.text}`).join(' · ');
  const live = !!e.presentation && e.presentation.id === liveId;
  return (
    <ListLinkRow
      href={href({ page: 'event', id: e.id })}
      start={<DateTile date={e.date} />}
      title={<TitleWithCalendar title={e.title || <span className="text-stone-400">{t('calendar.untitled')}</span>} calendar={calendar} />}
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
}

/** Events a list per month, ↑ ↓ Home End running through them as one list. */
export function EventList({ rows, today, liveId }: { rows: ListRow[]; today: string; liveId?: string }) {
  const months: { month: string; rows: ListRow[] }[] = [];
  for (const r of rows) {
    const month = (r.date ?? '').slice(0, 7);
    if (months.at(-1)?.month !== month) months.push({ month, rows: [] });
    months.at(-1)!.rows.push(r);
  }
  const starts = months.map((_, i) => months.slice(0, i).reduce((n, m) => n + m.rows.length, 0));
  const roving = useRovingList(rows.length);
  const rentals = useRentals().on;
  // Each row's calendar's colour before its title, while the church has two or more (docs/calendars.md).
  const list = useCalendars();
  const calendarFor = (e: ListRow) => (calendarsShown(list) ? calendarOf(list, e.calendarId) : undefined);
  return (
    <div className="space-y-5" onKeyDown={roving.onKeyDown}>
      {months.map((m, mi) => (
        <ListSection key={m.month} title={monthTitle(m.month, today)}>
          {m.rows.map((e, i) => (
            <EventRow key={e.id} e={e} today={today} liveId={liveId} nav={roving.item(starts[mi]! + i)} rentals={rentals} calendar={calendarFor(e)} />
          ))}
        </ListSection>
      ))}
    </div>
  );
}
