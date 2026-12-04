// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own secret links, under Mina inställningar, to the
// church's events or to the ones they are in; and the church's public link, which an Admin turns on, to its events
// that are Publik. Each is an iCal feed the server builds from the organisation's data (views/calendar-feed.ts).
import { z } from 'zod';
import { mailLanguage } from './accounts.ts';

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
  /** The organisation whose events it holds. */
  orgName: string;
  createdAt: number;
  /** Null until a calendar first fetched it. */
  lastUsedAt: number | null;
}

/** `POST /api/auth/calendar-feeds`: a new link in the session's organisation, its texts in the app's language then. */
export const createCalendarFeedRequest = z.object({
  name: z.string().trim().min(1).max(CALENDAR_FEED_LIMITS.feedName),
  scope: z.enum(CALENDAR_FEED_SCOPES),
  language: mailLanguage.optional(),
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
}

/** `PUT /api/org/public-calendar`: an Admin turns the public link on or off; `replace` gives it a new address. */
export const setPublicCalendarRequest = z.object({ on: z.boolean(), replace: z.boolean().optional() });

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
