// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own links, made and deleted under Mina inställningar,
// and an organisation's public link, which an Admin turns on, off or gives a new address; and which feed a secret is.
import {
  CALENDAR_FEED_LIMITS,
  CALENDAR_FEED_PREFIX,
  publicCalendarPath,
  type CalendarFeedCreated,
  type CalendarFeedRow,
  type CalendarFeedScope,
  type PublicCalendar,
} from '@gp/core';
import { newRowId, newSecret, newShortSecret, sha256 } from '../crypto.ts';
import type { GlobalSql, Row } from './sql.ts';

/** What a feed's secret names: the organisation, whose events it holds, and for a member's own link whose it is. */
export interface CalendarFeedTarget {
  orgId: string;
  orgName: string;
  scope: 'public' | CalendarFeedScope;
  /** The member whose link it is; null for the public one. */
  userId: string | null;
  language: 'sv' | 'en';
  /** The calendars it holds, null for all (docs/calendars.md). */
  calendars: string[] | null;
}

/** How seldom a fetch is written down: a calendar fetches every hour or so, and the list shows the day. */
const TOUCH_MS = 60 * 60_000;

/** A feed's calendars as stored, a JSON array of ids; null, or anything that does not read as one, for all. */
function calendarsOf(json: unknown): string[] | null {
  try {
    const v: unknown = typeof json === 'string' ? JSON.parse(json) : null;
    return Array.isArray(v) && v.length && v.every((x) => typeof x === 'string') ? (v as string[]) : null;
  } catch {
    return null;
  }
}

/** Calendars to store: their ids as JSON, or null for all. */
const storedCalendars = (calendars: string[] | null) => (calendars ? JSON.stringify([...new Set(calendars)]) : null);

const feedRow = (r: Row): CalendarFeedRow => ({
  id: String(r.id),
  name: String(r.name),
  scope: r.scope === 'mine' ? 'mine' : 'all',
  orgId: String(r.org_id),
  orgName: String(r.org_name),
  createdAt: Number(r.created_at),
  lastUsedAt: r.last_used_at === null ? null : Number(r.last_used_at),
  calendars: calendarsOf(r.calendars),
});

/** What a member may change of their own link (`updateCalendarFeedRequest`): each left as it is when not named. */
export interface CalendarFeedChange {
  name?: string;
  scope?: CalendarFeedScope;
  calendars?: string[] | null;
}

export class CalendarFeedService {
  constructor(
    private sql: GlobalSql,
    private now: () => number,
  ) {}

  /** A user's links in every organisation, newest first. */
  async list(userId: string): Promise<CalendarFeedRow[]> {
    const rows = await this.sql.all(
      `SELECT f.id, f.name, f.scope, f.org_id, f.created_at, f.last_used_at, f.calendars, o.name AS org_name FROM calendar_feeds f JOIN orgs o ON o.id = f.org_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC, f.id`,
      [userId],
    );
    return rows.map(feedRow);
  }

  /**
   * A new link of the user's in `orgId`, holding `calendars` (null for all), at most CALENDAR_FEED_LIMITS.feedsPerUser;
   * `forbidden` unless they are a member there.
   */
  async create(
    userId: string,
    orgId: string,
    name: string,
    scope: CalendarFeedScope,
    language: 'sv' | 'en',
    calendars: string[] | null = null,
  ): Promise<CalendarFeedCreated | 'forbidden' | 'limit'> {
    const [m] = await this.sql.all('SELECT o.name FROM memberships m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = ? AND m.org_id = ?', [userId, orgId]);
    if (!m) return 'forbidden';
    const id = newRowId();
    const secret = newSecret(CALENDAR_FEED_PREFIX);
    const now = this.now();
    // One statement checks the cap and inserts, so two at once cannot pass it.
    const n = await this.sql.run(
      `INSERT INTO calendar_feeds (id, token_hash, user_id, org_id, name, scope, language, created_at, calendars) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE (SELECT count(*) FROM calendar_feeds WHERE user_id = ?) < ?`,
      [id, await sha256(secret), userId, orgId, name, scope, language, now, storedCalendars(calendars), userId, CALENDAR_FEED_LIMITS.feedsPerUser],
    );
    if (n !== 1) return 'limit';
    return { feed: { id, name, scope, orgId, orgName: String(m.name), createdAt: now, lastUsedAt: null, calendars: calendarsOf(storedCalendars(calendars)) }, secret };
  }

  /**
   * One of the user's own links changed (Lars, 2026-12-07): its name, which events, which calendars; its secret, and so
   * its address, stays, so a calendar subscribed to it shows the change at its next fetch.
   */
  async update(userId: string, feedId: string, change: CalendarFeedChange): Promise<CalendarFeedRow | 'not-found'> {
    const set = [
      ...(change.name !== undefined ? [['name', change.name]] : []),
      ...(change.scope !== undefined ? [['scope', change.scope]] : []),
      ...(change.calendars !== undefined ? [['calendars', storedCalendars(change.calendars)]] : []),
    ] as [string, string | null][];
    if (set.length) {
      const n = await this.sql.run(`UPDATE calendar_feeds SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? AND user_id = ?`, [...set.map(([, v]) => v), feedId, userId]);
      if (n !== 1) return 'not-found';
    }
    return (await this.list(userId)).find((f) => f.id === feedId) ?? 'not-found';
  }

  /** Deletes one of the user's own links: a calendar fetching it is answered 404 from then on. */
  async remove(userId: string, feedId: string): Promise<'ok' | 'not-found'> {
    const n = await this.sql.run('DELETE FROM calendar_feeds WHERE id = ? AND user_id = ?', [feedId, userId]);
    return n === 1 ? 'ok' : 'not-found';
  }

  /** The organisation's public link: its path, with its name as it is now, and its calendars; a null path while it is off. */
  async publicOf(orgId: string): Promise<PublicCalendar> {
    const [r] = await this.sql.all('SELECT p.token, p.calendars, o.name FROM public_calendars p JOIN orgs o ON o.id = p.org_id WHERE p.org_id = ?', [orgId]);
    return r ? { path: publicCalendarPath(String(r.name), String(r.token)), calendars: calendarsOf(r.calendars) } : { path: null, calendars: null };
  }

  /**
   * Turns the public link on (the one it had, or a new one with `replace`, the old one then answered 404) or off, and
   * sets the calendars it holds when `calendars` is given (null for all); the link as it is now.
   */
  async setPublic(orgId: string, on: boolean, replace = false, calendars?: string[] | null): Promise<PublicCalendar> {
    if (!on) {
      await this.sql.run('DELETE FROM public_calendars WHERE org_id = ?', [orgId]);
      return { path: null, calendars: null };
    }
    const token = newShortSecret();
    await this.sql.run(
      `INSERT INTO public_calendars (org_id, token, created_at) VALUES (?, ?, ?) ON CONFLICT (org_id) DO ${replace ? 'UPDATE SET token = excluded.token, created_at = excluded.created_at' : 'NOTHING'}`,
      [orgId, token, this.now()],
    );
    if (calendars !== undefined) await this.sql.run('UPDATE public_calendars SET calendars = ? WHERE org_id = ?', [storedCalendars(calendars), orgId]);
    return this.publicOf(orgId);
  }

  /**
   * Which feed a secret is: a member's own link while they are a member of its organisation (its last fetch written
   * down now and then), or an organisation's public link; null for anything else.
   */
  async resolve(secret: string): Promise<CalendarFeedTarget | null> {
    if (!secret.startsWith(CALENDAR_FEED_PREFIX)) {
      const [r] = await this.sql.all('SELECT p.org_id, p.calendars, o.name FROM public_calendars p JOIN orgs o ON o.id = p.org_id WHERE p.token = ?', [secret]);
      // The church's own words are Swedish so far; a public feed has none but the church's name.
      return r ? { orgId: String(r.org_id), orgName: String(r.name), scope: 'public', userId: null, language: 'sv', calendars: calendarsOf(r.calendars) } : null;
    }
    const [r] = await this.sql.all(
      `SELECT f.id, f.user_id, f.org_id, f.scope, f.language, f.last_used_at, f.calendars, o.name FROM calendar_feeds f JOIN orgs o ON o.id = f.org_id
       JOIN memberships m ON m.user_id = f.user_id AND m.org_id = f.org_id WHERE f.token_hash = ?`,
      [await sha256(secret)],
    );
    if (!r) return null;
    const now = this.now();
    if (r.last_used_at === null || now - Number(r.last_used_at) > TOUCH_MS) await this.sql.run('UPDATE calendar_feeds SET last_used_at = ? WHERE id = ?', [now, r.id]);
    return { orgId: String(r.org_id), orgName: String(r.name), scope: r.scope === 'mine' ? 'mine' : 'all', userId: String(r.user_id), language: r.language === 'en' ? 'en' : 'sv', calendars: calendarsOf(r.calendars) };
  }
}
