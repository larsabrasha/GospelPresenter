import { NO_ROOM } from './calendar/week.ts';
import type { StartFlags } from './StartFilters.tsx';

// The start page's view, search and filters in its address (docs/planning.md, "One list"; Lars, 2026-12-09: to be
// bookmarked): `/?view=table&q=fika&date=2026-12&presentation=1&mine=1&rentals=1&hide-calendars=…&hide-rooms=…`. An
// address with none of them is the start page as this device left it; the page then writes what it shows into it,
// Lista, the default, unnamed (Lars, 2026-12-10: `?view=list` was noise), so Lista with nothing on is the bare `/`.

export type StartView = 'list' | 'table' | 'week';
export const START_VIEWS: StartView[] = ['list', 'table', 'week'];

/** What the address holds: the view, the search, the quick filters, and Datum's month or day while it is on. */
export interface StartUrl {
  view: StartView;
  query: string;
  flags: StartFlags;
  /** Datum's month, `YYYY-MM`, or day, `YYYY-MM-DD`; null while Datum is off. */
  date: string | null;
}

const KEYS = ['view', 'q', 'date', 'presentation', 'mine', 'rentals', 'hide-calendars', 'hide-rooms'];
/** Utan lokal in `hide-rooms`, whose key is empty. */
const NONE = 'none';

const ids = (value: string | null) => (value ?? '').split(',').filter(Boolean);

/** The start page `search` names, or null when it names none of it. */
export function readStartUrl(search: string): StartUrl | null {
  const p = new URLSearchParams(search);
  if (!KEYS.some((k) => p.has(k))) return null;
  const view = START_VIEWS.find((v) => v === p.get('view')) ?? 'list';
  const date = p.get('date');
  const valid = date && /^\d{4}-\d{2}(-\d{2})?$/.test(date) ? date : null;
  return {
    view,
    query: p.get('q') ?? '',
    date: valid,
    flags: {
      calendar: valid !== null,
      presentation: p.get('presentation') === '1',
      mine: p.get('mine') === '1',
      rentals: p.get('rentals') === '1',
      hiddenCalendars: ids(p.get('hide-calendars')),
      hiddenRooms: ids(p.get('hide-rooms')).map((id) => (id === NONE ? NO_ROOM : id)),
    },
  };
}

/** The address's query for `s`, empty for Lista with nothing on. */
export function startSearch(s: StartUrl): string {
  const p = new URLSearchParams();
  if (s.view !== 'list') p.set('view', s.view);
  if (s.query) p.set('q', s.query);
  if (s.flags.calendar && s.date) p.set('date', s.date);
  for (const flag of ['presentation', 'mine', 'rentals'] as const) if (s.flags[flag]) p.set(flag, '1');
  if (s.flags.hiddenCalendars.length) p.set('hide-calendars', s.flags.hiddenCalendars.join(','));
  if (s.flags.hiddenRooms.length) p.set('hide-rooms', s.flags.hiddenRooms.map((id) => (id === NO_ROOM ? NONE : id)).join(','));
  return p.size ? `?${p.toString()}` : '';
}
