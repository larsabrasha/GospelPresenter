// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own secret links, under Mina inställningar, to the
// church's events or to the ones they are in; and the church's public link, which an Admin turns on, to its events
// that are Publik. Each is an iCal feed the server builds from the organisation's data (views/calendar-feed.ts).
import { z } from 'zod';
import { mailLanguage } from './accounts.ts';
import { EVENT_LIMITS } from './calendar.ts';

export const CALENDAR_FEED_LIMITS = {
  /** Links per person (AUTH-R14). */
  feedsPerUser: 10,
  /** The most characters of a link's name. */
  feedName: 200,
} as const;

/** What a member's own link starts with. A public link's secret has no prefix: it is 16 letters and digits. */
export const CALENDAR_FEED_PREFIX = 'gpcal_';

/**
 * What a member's own link holds: `all`, every event of the church, as the app shows them to a member; `mine`, the
 * events where a field holds them as a person (the start page's Mina). Text that happens to be their name does not count.
 */
export const CALENDAR_FEED_SCOPES = ['all', 'mine'] as const;
export type CalendarFeedScope = (typeof CALENDAR_FEED_SCOPES)[number];

/** A member's link as Mina inställningar lists it: never its secret, which is shown once (AUTH-R13). */
export interface CalendarFeedRow {
  id: string;
  name: string;
  scope: CalendarFeedScope;
  /** The organisation whose events it holds: its id, whose calendars `calendars` names, and its name. */
  orgId: string;
  orgName: string;
  createdAt: number;
  /** Null until a calendar first fetched it. */
  lastUsedAt: number | null;
  /** The calendars it holds (docs/calendars.md): their ids, or null for all, those made later too. */
  calendars: string[] | null;
}

/**
 * The calendars a link holds: ids of the organisation's calendars, at least one, or null for all. An id it does not
 * have holds nothing, and one removed holds the calendar its events went to (views/calendar-feed.ts).
 */
const feedCalendars = z.array(z.string().min(1).max(100)).min(1).max(EVENT_LIMITS.calendars).nullable();

/** `POST /api/auth/calendar-feeds`: a new link in the session's organisation, its texts in the app's language then. */
export const createCalendarFeedRequest = z.object({
  name: z.string().trim().min(1).max(CALENDAR_FEED_LIMITS.feedName),
  scope: z.enum(CALENDAR_FEED_SCOPES),
  calendars: feedCalendars.optional(),
  language: mailLanguage.optional(),
});

/**
 * `PATCH /api/auth/calendar-feeds/{id}`: one's own link changed, what it names (Lars, 2026-12-07): its name, which
 * events and which calendars; its secret and address stay, so a calendar subscribed to it goes on.
 */
export const updateCalendarFeedRequest = z.object({
  name: z.string().trim().min(1).max(CALENDAR_FEED_LIMITS.feedName).optional(),
  scope: z.enum(CALENDAR_FEED_SCOPES).optional(),
  calendars: feedCalendars.optional(),
});

/** The answer to a new link: the row, and the secret this once. */
export interface CalendarFeedCreated {
  feed: CalendarFeedRow;
  secret: string;
}

/**
 * `GET /api/org/public-calendar`: the church's public link's path (`publicCalendarPath`), shown to an Admin as often as
 * asked (it is meant to be put on the church's website), or null while it is off.
 */
export interface PublicCalendar {
  path: string | null;
  /** The calendars whose events that are Publik it holds, null for all (docs/calendars.md); null while off. */
  calendars: string[] | null;
}

/**
 * `PUT /api/org/public-calendar`: an Admin turns the public link on or off; `replace` gives it a new address; `calendars`
 * chooses the calendars it holds (null for all), kept while it is on.
 */
export const setPublicCalendarRequest = z.object({ on: z.boolean(), replace: z.boolean().optional(), calendars: feedCalendars.optional() });

/** A member's feed's path on the server: `/api/calendar/{secret}.ics`. */
export const calendarFeedPath = (secret: string) => `/api/calendar/${secret}.ics`;

/** The church's name as a part of an address: lower case, no accents, words joined by `-`; empty when nothing is left. */
function nameInPath(name: string): string {
  const plain = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return plain.replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
}

/**
 * The church's public feed's path (Lars, 2026-12-03): `/cal/{name}-{secret}.ics`, short enough to put on a website. The
 * name is only to read; the server finds the link by the secret alone, so a church renamed keeps its address working.
 */
export function publicCalendarPath(orgName: string, secret: string): string {
  const name = nameInPath(orgName);
  return `/cal/${name ? `${name}-` : ''}${secret}.ics`;
}
