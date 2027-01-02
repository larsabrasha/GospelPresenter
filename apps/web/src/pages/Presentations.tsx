import { controllableSessions, type Presentation } from '@gp/core';
import { useEffect, useMemo, useState } from 'react';
import { useDataReading, useDb } from '../db/react.tsx';
import { itemsOf, listPresentations, recentTemplates } from '../db/queries.ts';
import { startPage } from '../db/views.ts';
import { isHostWindow } from '../hostWindow.ts';
import { locale, t } from '../i18n.ts';
import { funPick, loadingText } from '../ui/playful.ts';
import { newId } from '../ids.ts';
import { EmptyPicture } from '../ui/Empty.tsx';
import { AppButton } from '../ui/AppButton.tsx';
import { useTrySave } from '../ui/AutoSave.tsx';
import { ChevronRightIcon } from '../ui/icons.tsx';
import { CARD, ROW_HOVER } from '../ui/List.tsx';
import { useStoredChoice } from '../ui/SortMenu.tsx';
import { PageContainer, PageHeader } from '../ui/PageContainer.tsx';
import { startAfresh } from '../ui/cameBack.ts';
import { currentRoute, href, navigate } from '../ui/router.ts';
import { usePageKeys } from '../ui/shortcuts.ts';
import { useShortcutGroup, type ShortcutGroup } from '../ui/ShortcutHelp.tsx';
import { usePhone } from '../ui/usePhone.ts';
import { useLow } from '../ui/useWide.ts';
import { useLiveSessions, type LiveLink } from '../live/remote.ts';
import { useStartCalendars } from './calendar/CalendarPill.tsx';
import { CalendarTable } from './calendar/CalendarTable.tsx';
import { calendarList, calendarTable, calendarWeeks, CALENDAR_READS, eventCounts, passes, rooms as roomsView, type Room, type Scope } from './calendar/data.ts';
import { EventList } from './calendar/EventList.tsx';
import { IcsImportDialog } from './calendar/IcsImportDialog.tsx';
import { ImportDialog } from './calendar/ImportDialog.tsx';
import { NewEventDialog } from './calendar/NewEventDialog.tsx';
import { mondayOf, weekNumber } from './calendar/week.ts';
import { WeekView, type SlotAt } from './calendar/WeekView.tsx';
import { EventsPrint } from './calendar/EventsPrint.tsx';
import { ShowEarlier } from './calendar/EarlierRows.tsx';
import { earlierToPrint, usePast } from './calendar/usePast.ts';
import { usePrint } from '../ui/print.tsx';
import { dateLabel, localToday, monthTitle } from './dashboard.ts';
import { DateChip } from './DateChip.tsx';
import { filtering, hiddenOf, NO_FLAGS, roomsHiddenOf, StartSearch, useStartFlags } from './StartFilters.tsx';
import { useRentals } from './calendar/Rentals.tsx';
import { StartCapsule, StartNew, StartViews } from './StartHeader.tsx';
import { readStartUrl, START_VIEWS, startSearch, type StartView } from './startUrl.ts';
import { UndatedRows } from './StartRows.tsx';
import { TemplatePicker } from './TemplatePicker.tsx';
import { HereOnlyButton } from './UseAccount.tsx';
import { detailsArgs, PresentationDetailsDialog } from './presentation-editor/PresentationDetailsDialog.tsx';

/**
 * "Skapa presentation", Bara en presentation of Ny händelse: the details dialog, prefilled (spec 03, PRES-A2). From a
 * template, its name (PRES-A3); no date, time or place, which are an event's (Lars, 2026-12-07).
 */
function CreatePresentationDialog({ template, onClose, onBack }: { template: Presentation | null; onClose: () => void; onBack?: () => void }) {
  const db = useDb();
  const trySave = useTrySave();
  return (
    <PresentationDetailsDialog
      onBack={onBack}
      initial={{
        name: template?.name ?? t('presentations.defaultName'),
        description: '',
      }}
      onSave={async (d) => {
        const id = newId();
        const fields = detailsArgs(d);
        // From a template: its items as they are now, each copy with an id of its own.
        const items = template ? (await itemsOf(db, template.id)).map((item) => ({ from: item.id, id: newId() })) : [];
        const write = template
          ? db.mutate('createFromTemplate', { id, templateId: template.id, ...fields, items, at: Date.now() })
          : db.mutate('createPresentation', { id, ...fields });
        if (await trySave(write)) navigate({ page: 'presentation', id });
      }}
      onClose={onClose}
    />
  );
}

/**
 * What this window presents, at the top of the start page (docs/layout-2-0.md), as Music's Now Playing (Lars,
 * 2026-11-03): a card as the list's, red only in its slowly pulsing dot and the line "Visas just nu", and the whole
 * card opens it, with a › at its end rather than a button of its own.
 */
function OwnLive({ p }: { p: Presentation }) {
  return (
    <a
      href={href({ page: 'presentation', id: p.id })}
      aria-label={`${t('remote.nowShowing')}: ${p.name}`}
      className={`${CARD} flex items-center gap-3.5 px-5 py-3 no-underline text-inherit ${ROW_HOVER}`}
    >
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-red-500">
          <span className="size-2 rounded-full bg-red-500 animate-pulse" />
          {t('remote.nowShowing')}
        </span>
        <span className="text-[17px] lg:text-[15px] font-semibold truncate">{p.name}</span>
        <span className="text-[13px] text-stone-500 dark:text-stone-400 truncate empty:hidden">{[p.time, p.location].filter(Boolean).join(' · ')}</span>
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-stone-400 dark:text-stone-600" />
    </a>
  );
}

/**
 * "Visas just nu" (spec 04 §2, LIVE-A27): a card per session elsewhere in the
 * organisation that allows remote control, with "Ta kontroll". Never this
 * window's own session, which OwnLive shows.
 */
function LiveNow({ link, ownSessionId }: { link: LiveLink; ownSessionId: string }) {
  const { sessions } = useLiveSessions(link);
  // By presentation name, then id, so the cards keep their places (Dashboard.razor).
  const shown = controllableSessions(sessions, ownSessionId)
    .toSorted((a, b) => (a.presentationName ?? '').localeCompare(b.presentationName ?? '', locale(), { sensitivity: 'base' }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!shown.length) return null;
  return (
    <ul className="space-y-5" aria-label={t('remote.nowShowing')}>
      {shown.map((s) => (
        <li key={s.id} className="bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800 overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-block size-2 rounded-full bg-emerald-500 shrink-0 animate-pulse" />
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">{t('remote.nowShowing')}</div>
                <div className="text-sm font-medium text-stone-700 dark:text-stone-200 truncate">{s.presentationName || t('remote.nowShowingUnknown')}</div>
                <div className="text-xs text-stone-500 dark:text-stone-400 truncate">{s.deviceName}</div>
              </div>
            </div>
            {s.presentationId && (
              <a
                className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-medium hover:bg-emerald-600 no-underline"
                href={href({ page: 'presentation', id: s.presentationId, remote: true, session: s.id })}
              >
                {t('remote.takeControl')}
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The start page's keys in the help dialog (Dashboard.razor's scope). */
/** No rooms, one array so the filters do not change with each render while they load. */
const NO_ROOMS: Room[] = [];

const KEYS: ShortcutGroup = {
  title: t('shortcuts.group.dashboard'),
  lines: [
    { keys: ['n'], text: t('shortcuts.newEvent') },
    { keys: ['ArrowDown'], text: t('shortcuts.moveThroughList') },
    { keys: ['Enter'], text: t('shortcuts.openPresentation') },
  ],
};

/**
 * The start page (docs/planning.md, "One list"; Lars, 2026-11-28): what happens in the church, under the church's
 * name, as Lista or Tabell, each row an event, its presentation a button away; a search and quick filters narrow it,
 * Kalender among them, a month above the list. Presentations without a date fold into one row at the top. + and `n`
 * start Ny händelse, whose last row is Bara en presentation (Lars, 2026-11-29).
 */
export function Presentations({ link, ownSessionId, manageTemplates, orgName, userId }: { link: LiveLink; ownSessionId: string; manageTemplates: boolean; orgName: string; userId: string }) {
  const today = localToday();
  const phone = usePhone();
  // No room for Tabell: a phone's width, or a window as low as a phone lying down (Lars, 2026-12-13).
  const low = useLow();
  const noTable = phone || low;
  // What the address names (startUrl.ts; Lars, 2026-12-09: to be bookmarked), read once; else this device's.
  const [named] = useState(() => readStartUrl(location.search));
  // Lista, Tabell or Vecka, this device's, as a library's view (Lars, 2026-11-27); Tabell not where there is no room for it.
  const [stored, storeView] = useStoredChoice('presentations-view', START_VIEWS);
  const [namedView, setNamedView] = useState(named?.view);
  const chosen = namedView ?? (stored as StartView);
  const view: StartView = noTable && chosen === 'table' ? 'list' : chosen;
  const setView = (v: string) => {
    startAfresh();
    setNamedView(undefined);
    storeView(v);
  };
  const [flags, setFlags] = useStartFlags(named?.flags);
  const [query, setQuery] = useState(named?.query ?? '');
  // The search opens from the capsule, with the filters under it (StartFilters.tsx); a search named is open.
  const [searchOpen, setSearchOpen] = useState(!!named?.query);
  const [month, setMonth] = useState(named?.date?.slice(0, 7) ?? today.slice(0, 7));
  const [day, setDay] = useState<string | null>(named?.date?.length === 10 ? named.date : null);
  // The day Vecka shows, null for today; its week is the one shown (WeekView.tsx).
  const [weekDay, setWeekDay] = useState(named?.week ?? null);
  const week = mondayOf(weekDay ?? today);
  // The address follows what the page shows, without a step in the history of its own; after each render, so a link
  // to the bare start page while it is open (the logo) gets it back.
  const search = startSearch({ view, query, flags, date: day ?? month, week: weekDay });
  useEffect(() => {
    // Only while the address is the start page's: Inställningar opens over it at its own.
    if (currentRoute().page === 'presentations' && location.search !== search) history.replaceState(history.state, '', location.pathname + search + location.hash);
  });
  const searching = query.trim() !== '';
  // Kalender has no say in Vecka, which has its own days.
  const pickingDay = flags.calendar && view !== 'week';
  // Vecka's week, a month's events under Kalender, every event while searching, else the coming, and over it, asked for
  // by Visa tidigare, the weeks that have been (usePast).
  const scope: Scope = view === 'week' ? { week } : pickingDay ? { month } : searching ? { all: true } : { today };
  const listing = pickingDay ? 'month' : searching ? 'found' : 'coming';
  // Uthyrningar counts only while the church has rentals on (calendar/Rentals.tsx).
  const rentals = useRentals().on;
  const onlyRentals = rentals && flags.rentals;
  // Kalendrar, while the church has two or more, the subscribed ones counted (docs/calendars.md).
  const churchCalendars = useStartCalendars();
  const hidden = hiddenOf(flags, churchCalendars);
  // Lokaler, while the church has a room: the events in none of the rooms shown left out, in Vecka the rooms too.
  const churchRooms = useDataReading(roomsView, [], CALENDAR_READS) ?? NO_ROOMS;
  const hiddenRooms = roomsHiddenOf(flags, churchRooms);
  const filter = { presentation: flags.presentation, mine: flags.mine, rentals: onlyRentals, query, day: pickingDay ? day : null, hidden, rooms: hiddenRooms };
  // The search, hidden until 🔍, searches and filters Vecka too, all but Datum (Lars, 2026-12-07; before, Vecka had
  // none: 2026-11-30).
  // The same function while the filter is the same, so the rows and Tabell's memoised rows are not worked out again.
  const filterKey = JSON.stringify({ ...filter, hidden: [...hidden], rooms: [...hiddenRooms] });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `filterKey` is `filter` written out; its sets are new each render.
  const keep = useMemo(() => passes(filter, userId), [filterKey, userId]);
  // Lista's and Vecka's rows; Tabell reads its own (CalendarTable), so not these too (2026-12-09).
  const listed = view !== 'table';
  const rows = useDataReading((db) => (!listed ? Promise.resolve(undefined) : view === 'week' ? calendarWeeks(db, week) : calendarList(db, { ...scope, subscribed: true })), [listed, view, JSON.stringify(scope)], CALENDAR_READS);
  const shown = useMemo(() => rows?.filter(keep), [rows, keep]);
  // The presentations without a date, as the core groups them (docs/view-models.md); how many events there are.
  // Read again only when a presentation changes, not at every change in the church (2026-12-09).
  const page = useDataReading((db) => startPage(db, today), [today], ['presentations']);
  const counts = useDataReading((db) => eventCounts(db, today), [today], CALENDAR_READS);
  const past = usePast(view, JSON.stringify(flags), view !== 'week' && !pickingDay && !searching, !!counts?.past);
  const templates = useDataReading(recentTemplates, [], ['presentations']);
  const { sessions } = useLiveSessions(link);
  // Skapa's two steps, each with the step before it, if any, for its ‹ (Lars, 2026-12-07).
  const [picking, setPicking] = useState<{ back?: () => void } | null>(null);
  // Skapa: the details dialog, blank (null) or from a template; first the picker when there are templates.
  const [creating, setCreating] = useState<{ template: Presentation | null; back?: () => void } | null>(null);
  // Ny händelse: from + or `n` (true), or from a free hour in Vecka, with its day, time and room.
  const [newEvent, setNewEvent] = useState<boolean | SlotAt>(false);
  // Importera: from an Excel sheet or from a calendar.
  const [importing, setImporting] = useState<false | 'sheet' | 'calendar'>(false);
  const { print, printing } = usePrint();
  const store = useDb();
  // Skriv ut…: what the list shows, its filters, its month and its earlier weeks too, as the church's sheet (EventsPrint).
  const printList = async () => {
    const [all, been] = await Promise.all([calendarTable(store, scope), earlierToPrint(store, today, past.weeks, keep)]);
    const what = view === 'week' ? t('week.title', { n: weekNumber(week) }) : pickingDay ? monthTitle(month, today, true) : searching ? `”${query.trim()}”` : t(been.rows.length ? 'print.earlierAndComing' : 'print.coming');
    print(<EventsPrint title={`${orgName} · ${what}`} today={today} data={{ columns: [...new Set([...all.columns, ...been.columns])], rows: [...been.rows, ...all.rows.filter(keep)] }} />);
  };
  const livePresentation = sessions.find((s) => s.id === ownSessionId)?.presentationId ?? undefined;
  // What this window presents may be past, or another month's: looked up among all.
  const ownLive = useDataReading((db) => (livePresentation ? listPresentations(db) : Promise.resolve([])), [livePresentation], ['presentations'])?.find((p) => p.id === livePresentation);
  // Drawn once the calendars are read too: before, a row showed white, or an event of a calendar unticked showed, for
  // the moment until they were (Lars, 2026-12-10).
  const ready = page && counts && churchCalendars;
  // A subscribed calendar's coming events (holidays) are a list to show, not an empty church (2026-12-13).
  const empty = page && counts && !page.undated.length && counts.coming + counts.past + counts.subscribed === 0;
  // The plain coming list, with the undated row at its top; a filter or a search shows what it finds.
  const plain = !pickingDay && !searching && !flags.mine && !onlyRentals && !hidden.size && !hiddenRooms.size && view !== 'week';
  // Nothing ahead in the plain list or table: a picture, as an empty page has, and the way to the next (Lars, 2026-12-07).
  const nothingAhead = plain && !flags.presentation && !!counts && counts.coming + counts.subscribed === 0 && !page?.undated.length;
  const emptyText = plain ? t('start.noMatch') : pickingDay && !searching && !flags.presentation && !flags.mine && !onlyRentals && !hidden.size && !hiddenRooms.size ? t('presentations.noneThen') : t('start.noMatch');
  // In place of the rows there are none of; nothing ahead but something behind, the way there too (issue 156).
  const nothing = (open: boolean) =>
    nothingAhead ? (
      <EmptyPicture picture={<CalendarPicture />} title={t('calendar.noComing')} text={t('calendar.noComingText')}>
        <AppButton onClick={() => setNewEvent(true)}>{t('calendar.new')}</AppButton>
        {past.offered && !open && <ShowEarlier plain onClick={past.more} />}
      </EmptyPicture>
    ) : (
      <p className="px-5 text-sm text-stone-400">{emptyText}</p>
    );
  const startCreating = (back?: () => void) => (templates?.length ? setPicking({ back }) : setCreating({ template: null, back }));
  // On a phone the search shows while opened, and while a filter is on, so a narrowed list says why; on a computer
  // always (Lars, 2026-12-08); in any view but
  // an empty church's. Datum has no say over Vecka, which has its own days.
  const narrowed = filtering({ ...flags, calendar: pickingDay }, rentals, hidden, hiddenRooms);
  const searchShown = !empty && (!phone || searchOpen || narrowed);
  // A filter changed keeps the search open, so the last one turned off does not close it with the filters.
  const changeFlags = (f: typeof flags) => {
    setSearchOpen(true);
    setFlags(f);
  };
  const closeSearch = () => {
    setQuery('');
    setFlags(NO_FLAGS);
    setSearchOpen(false);
  };
  const dateChip = (
    <DateChip
      on={flags.calendar}
      text={day ? dateLabel(day, today, false) : monthTitle(month, today)}
      month={month}
      onMonth={(m) => {
        setMonth(m);
        setDay(null);
      }}
      day={day}
      today={today}
      // Datum's dots: the days with an event the filters other than the day let through.
      keep={passes({ ...filter, day: null }, userId)}
      onPick={(d) => {
        setDay(d);
        if (!flags.calendar) changeFlags({ ...flags, calendar: true });
      }}
      onClear={() => {
        setDay(null);
        changeFlags({ ...flags, calendar: false });
      }}
    />
  );
  // The views, the capsule of the search and ⋯, and +.
  const headingRow = (
    <>
      {!empty && <StartViews value={view} onChange={setView} table={!noTable} />}
      {/* On a phone the rest at the right, the views or not. */}
      <span className="flex-1" />
      <StartCapsule
        onSearch={!empty && phone ? () => (searchShown ? closeSearch() : setSearchOpen(true)) : undefined}
        searching={searchShown}
        onImport={() => setImporting('sheet')}
        onImportCalendar={() => setImporting('calendar')}
        onPrint={() => void printList()}
        manageTemplates={manageTemplates}
      />
      <StartNew onClick={() => setNewEvent(true)} />
    </>
  );
  useShortcutGroup(KEYS);
  usePageKeys((e) => {
    if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !picking && !creating && !newEvent) {
      e.preventDefault();
      setNewEvent(true);
    }
  });

  // Tabell and Vecka take the window's width, Vecka up to a wide screen's, so many columns show without scrolling
  // sideways (Lars, 2026-11-28; Tabell the whole width, Lars, 2026-12-08: it scrolled sideways with room at its sides);
  // Lista keeps the reading column, and so do the title and the filters over every view (Lars, 2026-11-30: the top
  // stays as on Lista).
  const wide = view !== 'list' && !empty;
  // Lista's column is 720 px with the container's 12 px padding inside it; here the padding is the column's own, so
  // the heading stays put as the views change (Lars, 2026-12-07), and the column is as much wider than its room: by
  // margins, as one centred with `auto` starts at its room's left when it is wider than it (issue 139).
  const column = wide ? 'sm:mx-[max(-0.75rem,calc((100%-45rem)/2))] sm:px-3' : '';
  // Tabell as tall as the page's room under the heading, scrolling itself (CalendarTable), and so is a computer's Vecka,
  // its hours scrolling under its days' names (WeekView).
  const sheet = (view === 'table' || (view === 'week' && !phone)) && wide;
  return (
    // Back from an event, each view where it was (keepScroll.ts).
    <PageContainer scrollPart={view}maxWidthClass={wide ? (view === 'table' ? 'sm:w-full' : 'sm:w-full max-w-[1600px]') : undefined} className={sheet ? 'h-full' : undefined}>
      <div className={column}>
        {/* One heading row at every width (Lars, 2026-12-07: a computer as a phone): the views, the capsule of the
            search and ⋯, and +; the search on a row of its own under it, opened by 🔍 on a phone and always there on a
            computer (Lars, 2026-12-08), the row staying. A phone has the
            church's name in the bar (TopBar.tsx), the row close under it where the title would have stood. */}
        {phone && <h1 className="sr-only">{orgName}</h1>}
        <div className={phone ? '-mt-5' : ''}>
          {phone ? (
            <>
              <div className="flex items-center gap-2 px-2">{headingRow}</div>
              {isHostWindow() && (
                <div className="flex px-2 pt-3">
                  <HereOnlyButton />
                </div>
              )}
            </>
          ) : (
            <PageHeader title={orgName} large beside={isHostWindow() && <HereOnlyButton />}>
              {/* At the right as far out as the search's ✕ under it (Lars, 2026-12-08). */}
              <span className="flex items-center gap-2 -mr-3">{headingRow}</span>
            </PageHeader>
          )}
          {searchShown && <StartSearch query={query} onQuery={setQuery} onClose={closeSearch} focus={searchOpen} closable={phone} flags={flags} onFlags={changeFlags} date={view !== 'week' && dateChip} rentals={rentals} calendars={churchCalendars} rooms={churchRooms} />}
        </div>
      </div>
      {ownLive && (
        <div className={column}>
          <OwnLive p={ownLive} />
        </div>
      )}
      {/* Hidden while nothing is live, so it adds no room between groups under the heading (Lars, 2026-12-12: twice
          the room above Vecka). */}
      <div className={`${column} empty:hidden`}>
        <LiveNow link={link} ownSessionId={ownSessionId} />
      </div>
      {picking && templates && (
        <TemplatePicker
          templates={templates}
          manage={manageTemplates}
          onClose={() => setPicking(null)}
          // Gone as it goes back, as Skapa presentation below: else it stayed mounted out of sight, modal, and the page
          // under it would not scroll (Lars, 2026-12-15: on a phone, after Bara en presentation and back).
          onBack={picking.back && (() => (setPicking(null), picking.back?.()))}
          onPick={(template) => {
            const back = picking.back;
            setPicking(null);
            setCreating({ template, back: () => setPicking({ back }) });
          }}
        />
      )}
      {creating && <CreatePresentationDialog template={creating.template} onClose={() => setCreating(null)} onBack={creating.back && (() => (setCreating(null), creating.back?.()))} />}
      {newEvent && (
        <NewEventDialog
          today={today}
          at={typeof newEvent === 'object' ? newEvent : undefined}
          manage={manageTemplates}
          onClose={() => setNewEvent(false)}
          onPresentation={() => {
            const from = newEvent;
            setNewEvent(false);
            startCreating(() => setNewEvent(from));
          }}
        />
      )}
      {importing === 'sheet' && <ImportDialog today={today} onClose={() => setImporting(false)} />}
      {importing === 'calendar' && <IcsImportDialog today={today} admin={manageTemplates} onClose={() => setImporting(false)} />}
      {printing}
      {!ready && (
        <div className={CARD}>
          <div className="loading-line px-4 py-3 text-stone-400">{loadingText()}</div>
        </div>
      )}
      {empty && (
        <EmptyPicture picture={<PresentationsPicture />} title={funPick(t('calendar.emptyTitle'), [t('fun.presentationsEmpty1'), t('fun.presentationsEmpty2')])} text={t('calendar.emptyText')}>
          <div className="flex flex-wrap justify-center gap-2">
            <AppButton onClick={() => setNewEvent(true)}>{t('calendar.new')}</AppButton>
            <AppButton variant="secondary" onClick={() => setImporting('sheet')}>
              {t('calendar.import')}
            </AppButton>
          </div>
        </EmptyPicture>
      )}
      {ready && !empty && (
        <div className={sheet ? 'flex-1 min-h-0 flex flex-col space-y-4' : 'space-y-4'}>
          {view === 'list' && plain && !flags.presentation && <UndatedRows rows={page.undated} today={today} liveId={livePresentation} />}
          {view === 'list' && shown && <EventList rows={shown} listing={listing} today={today} liveId={livePresentation} past={past} keep={keep} empty={nothing} nothingAhead={nothingAhead} />}
          {view === 'table' && <CalendarTable today={today} scope={scope} listing={listing} keep={keep} past={past} empty={nothing} nothingAhead={nothingAhead} emptyClassName={column} />}
          {view === 'week' && shown && <WeekView rows={shown} day={weekDay ?? today} onDay={(d) => setWeekDay(d === today ? null : d)} today={today} onSlot={setNewEvent} hidden={hiddenRooms} />}
        </div>
      )}
    </PageContainer>
  );
}


/** The empty start page's picture: a stack of slides and a plus. */
function PresentationsPicture() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 200 160" className="w-48 h-auto mb-6 text-stone-300 dark:text-stone-600" aria-hidden="true">
      <rect x="55" y="12" width="100" height="130" rx="8" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
      <rect x="35" y="22" width="100" height="130" rx="8" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="55" y1="50" x2="115" y2="50" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.5" />
      <line x1="55" y1="70" x2="110" y2="70" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
      <line x1="55" y1="83" x2="100" y2="83" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.25" />
      <line x1="55" y1="96" x2="105" y2="96" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.2" />
      <circle cx="155" cy="130" r="18" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="155" y1="121" x2="155" y2="139" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="146" y1="130" x2="164" y2="130" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** The start page's picture when nothing is planned ahead: a calendar's page with its days empty, and a plus. */
function CalendarPicture() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 200 160" className="w-48 h-auto mb-6 text-stone-300 dark:text-stone-600" aria-hidden="true">
      <rect x="35" y="22" width="120" height="118" rx="10" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="35" y1="50" x2="155" y2="50" stroke="currentColor" strokeWidth="2" />
      <line x1="65" y1="14" x2="65" y2="30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <line x1="125" y1="14" x2="125" y2="30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      {[66, 88, 110].flatMap((y) => [55, 80, 105, 130].map((x) => <rect key={`${x}-${y}`} x={x - 7} y={y - 6} width="14" height="12" rx="3" fill="currentColor" opacity="0.25" />))}
      <circle cx="155" cy="130" r="18" stroke="currentColor" strokeWidth="2" className="fill-stone-100 dark:fill-stone-800" />
      <line x1="155" y1="121" x2="155" y2="139" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="146" y1="130" x2="164" y2="130" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
