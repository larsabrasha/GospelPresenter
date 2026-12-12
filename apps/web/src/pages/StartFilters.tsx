import { useState, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CheckIcon, ChevronDownIcon, CloseIcon, DesktopIcon, KeyIcon, SearchIcon, UserIcon } from '../ui/icons.tsx';
import { CHIP, CHIP_OFF, CHIP_ON, POPOVER, usePopover } from '../ui/filterChip.ts';
import { SimpleInput } from '../ui/SimpleInput.tsx';
import { calendarsShown, CalendarTicks } from './calendar/CalendarPill.tsx';
import type { Calendar, Room } from './calendar/data.ts';
import { RoomFilter, roomIds } from './calendar/RoomFilter.tsx';
import { TickAll } from './calendar/TickAll.tsx';
import { toneOf } from './calendar/tones.ts';

// The start page's filters (docs/planning.md, "One list"; Lars, 2026-11-28): a search, and quick filters that add up:
// Datum (a month in a dropdown, DateChip; Välj dag before), Med presentation and Mina (Saknar folk went, Lars 2026-11-29: what is missing is
// not to be pointed at), Kalendrar while the church has two calendars or more (docs/calendars.md), and Lokaler while
// it has a room (Lars, 2026-12-08: over Vecka alone before), for Lista,
// Tabell and Vecka alike. The quick filters are this device's, as the view is; the search is not kept. The search
// opens from the capsule with the filters under it, and stays open while one is on (Lars, 2026-12-07; a computer as
// a phone).

export interface StartFlags {
  calendar: boolean;
  presentation: boolean;
  mine: boolean;
  /** Uthyrningar, while the church has rentals on (calendar/Rentals.tsx). */
  rentals: boolean;
  /** Kalendrar: the calendars left out (docs/calendars.md), so one made later shows; counted while the church has two or more. */
  hiddenCalendars: string[];
  /** Lokaler: the rooms left out, NO_ROOM for the events without one; shown while the church has rooms. */
  hiddenRooms: string[];
}
type Flag = 'presentation' | 'mine' | 'rentals';
/** No quick filter on: Rensa, and ✕ of the phone's search. */
export const NO_FLAGS: StartFlags = { calendar: false, presentation: false, mine: false, rentals: false, hiddenCalendars: [], hiddenRooms: [] };
const KEY = 'start-filters';
/** A kept list of ids, or none: kept by another version, it may be anything. */
const keptIds = (kept: unknown): string[] => (Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : []);

/** The quick filters, kept on this device, or `named` by the address (startUrl.ts); a browser that keeps nothing starts with none. */
export function useStartFlags(named?: StartFlags): [StartFlags, (f: StartFlags) => void] {
  const [flags, setFlags] = useState<StartFlags>(() => {
    if (named) return named;
    try {
      const kept = { ...NO_FLAGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StartFlags>) };
      return { ...kept, hiddenCalendars: keptIds(kept.hiddenCalendars), hiddenRooms: keptIds(kept.hiddenRooms) };
    } catch {
      return NO_FLAGS;
    }
  });
  const set = (f: StartFlags) => {
    setFlags(f);
    try {
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch {
      // storage refused: the filters hold until the page is left
    }
  };
  return [flags, set];
}

/**
 * A filter as Gmail's and Material's filter chips (Lars, 2026-11-30): off, white with a hairline, not grey as the app's
 * buttons; on, a light blue with a tick in place of its icon, a choice that is on rather than a button pressed.
 */
function Chip({ on, icon, onClick, children }: { on: boolean; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <AppButton variant="plain" aria-pressed={on} className={`${CHIP} px-3.5 ${on ? CHIP_ON : CHIP_OFF}`} onClick={onClick}>
      {on ? <CheckIcon className="size-4" /> : icon}
      {children}
    </AppButton>
  );
}

/** Whether a quick filter narrows the list; Uthyrningar only while the church has rentals on, Kalendrar and Lokaler while `hidden` and `hiddenRooms` hold one. */
export const filtering = (f: StartFlags, rentals: boolean, hidden: ReadonlySet<string>, hiddenRooms: ReadonlySet<string>) => f.calendar || f.presentation || f.mine || (rentals && f.rentals) || hidden.size > 0 || hiddenRooms.size > 0;

/**
 * The calendars `f` leaves out that the church has, while it has two or more (docs/calendars.md: nothing of calendars
 * shows with one): one removed, or another church's, is no filter.
 */
export const hiddenOf = (f: StartFlags, calendars: Calendar[] | undefined): ReadonlySet<string> =>
  new Set(calendarsShown(calendars) ? f.hiddenCalendars.filter((id) => calendars.some((c) => c.id === id)) : []);

/** The rooms `f` leaves out that the church has, and Utan lokal, while it has rooms: one deleted is no filter. */
export const roomsHiddenOf = (f: StartFlags, rooms: Room[]): ReadonlySet<string> => new Set(rooms.length ? f.hiddenRooms.filter((id) => roomIds(rooms).includes(id)) : []);

/** Kalendrar (docs/calendars.md): a chip that says which are shown, as Lokaler, opening the list to tick under Markera alla. */
function CalendarFilter({ calendars, hidden, onHidden }: { calendars: Calendar[]; hidden: ReadonlySet<string>; onHidden: (ids: string[]) => void }) {
  const { open, toggle, button, box, style } = usePopover(280);
  const shown = calendars.filter((c) => !hidden.has(c.id));
  const text = !hidden.size ? t('calendars.all') : shown.length === 1 ? shown[0]!.name : t('calendars.some', { n: shown.length });
  const flip = (id: string) => onHidden(hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id]);
  return (
    <>
      <AppButton variant="plain" ref={button} aria-haspopup="dialog" aria-expanded={open} className={`${CHIP} px-3.5 max-w-60 ${hidden.size ? CHIP_ON : CHIP_OFF}`} onClick={toggle}>
        <span className="sr-only">{`${t('calendars.title')}: `}</span>
        <span aria-hidden className="flex -space-x-0.5">
          {shown.slice(0, 3).map((c) => (
            <span key={c.id} className={`size-2 rounded-full ring-1 ring-surface ${toneOf(c.color).dot}`} />
          ))}
        </span>
        <span className="truncate">{text}</span>
        <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
      </AppButton>
      {open && (
        <div ref={box} role="dialog" aria-label={t('calendars.title')} className={POPOVER} style={style}>
          <TickAll all={!hidden.size} none={!shown.length} onAll={(on) => onHidden(on ? [] : calendars.map((c) => c.id))} />
          <CalendarTicks calendars={calendars} isOn={(id) => !hidden.has(id)} onFlip={flip} />
        </div>
      )}
    </>
  );
}

/** The quick filters but Datum, in the order of the chips, each with its icon. */
function flagsShown(rentals: boolean): { key: Flag; label: string; icon: ReactNode }[] {
  return [
    ...(rentals ? [{ key: 'rentals' as const, label: t('start.rentals'), icon: <KeyIcon className="size-4" /> }] : []),
    { key: 'presentation', label: t('start.withPresentation'), icon: <DesktopIcon className="size-4" /> },
    { key: 'mine', label: t('start.mine'), icon: <UserIcon className="size-4" /> },
  ];
}

/** What the filters under the search show and change: the quick filters, Datum, the church's calendars (Kalendrar while two or more) and rooms (Lokaler while it has one). */
type FilterProps = { flags: StartFlags; onFlags: (f: StartFlags) => void; date: ReactNode; rentals: boolean; calendars: Calendar[] | undefined; rooms: Room[] };

/** Datum (its chip and its dropdown, DateChip), the quick filters, Kalendrar, and Rensa while one is on: under the search. */
function FilterChips({ flags, onFlags, date, rentals, calendars, rooms, className }: FilterProps & { className: string }) {
  const flip = (k: Flag) => onFlags({ ...flags, [k]: !flags[k] });
  const hidden = hiddenOf(flags, calendars);
  const hiddenRooms = roomsHiddenOf(flags, rooms);
  return (
    <div className={className}>
      {/* Each with its icon, so the row reads as one set of filters (Lars, 2026-11-28). */}
      {date}
      {flagsShown(rentals).map((f) => (
        <Chip key={f.key} on={flags[f.key]} icon={f.icon} onClick={() => flip(f.key)}>
          {f.label}
        </Chip>
      ))}
      {calendarsShown(calendars) && <CalendarFilter calendars={calendars} hidden={hidden} onHidden={(ids) => onFlags({ ...flags, hiddenCalendars: ids })} />}
      {rooms.length > 0 && <RoomFilter rooms={rooms} hidden={hiddenRooms} onHidden={(ids) => onFlags({ ...flags, hiddenRooms: ids })} />}
      {/* Rensa while one is on, so it shows the list is narrowed, and the way back to all (Lars, 2026-11-30). */}
      {filtering(flags, rentals, hidden, hiddenRooms) && (
        <AppButton variant="plain" className="shrink-0 h-8 touch:h-9 px-2 text-sm cursor-pointer text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300" onClick={() => onFlags(NO_FLAGS)}>
          {t('start.clearFilters')}
        </AppButton>
      )}
    </div>
  );
}

/**
 * The search under the heading row, as Mail's: the field and ✕, and the filters under them (Lars, 2026-12-07: not in
 * ⋯). On a phone it is there while open (`closable`): ✕ empties the search, turns the filters off and closes it. On a
 * computer it is always there (Lars, 2026-12-08), without ✕ (Lars, 2026-12-09: one way to clear each thing; the
 * field's own ⓧ empties it, Rensa turns the filters off). Escape empties the field first, then turns the filters off and,
 * on a phone, closes it (one step at a time). `focus`: opened by 🔍, not shown for filters kept on.
 */
export function StartSearch({ query, onQuery, onClose, focus, closable, ...filters }: { query: string; onQuery: (q: string) => void; onClose: () => void; focus: boolean; closable: boolean } & FilterProps) {
  return (
    <div className="pt-3 space-y-2">
      <div className="flex items-center gap-2 px-2">
        <SimpleInput
          type="search"
          autoFocus={focus}
          icon={<SearchIcon className="size-4" />}
          aria-label={t('start.search')}
          placeholder={t('start.search')}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (query) onQuery('');
            else onClose();
          }}
          className="flex-1 h-8! touch:h-11! bg-stone-200/80! dark:bg-raised!"
        />
        {closable && (
          <AppButton variant="plain" aria-label={t('start.closeSearch')} title={t('start.closeSearch')} className="size-8 touch:size-11 shrink-0 rounded-full grid place-items-center cursor-pointer bg-stone-200/80 hover:bg-stone-300/70 dark:bg-raised dark:hover:bg-raised-2 text-stone-600 dark:text-stone-300" onClick={onClose}>
            <CloseIcon className="size-4" />
          </AppButton>
        )}
      </div>
      {/* On a phone scrolled sideways to the screen's edges, with room after the last; wrapped from a tablet's width, so
          Rensa is never cut at the column's edge (Lars, 2026-12-09). */}
      <FilterChips {...filters} className="flex gap-2 overflow-x-auto [scrollbar-width:none] -mx-3 px-5 after:content-[''] after:w-3 after:shrink-0 sm:flex-wrap sm:after:hidden" />
    </div>
  );
}
