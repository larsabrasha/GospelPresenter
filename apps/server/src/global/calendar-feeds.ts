// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own links, made and deleted under Mina inställningar,
// and an organisation's public link, which an Admin turns on, off or gives a new address; and which feed a secret is.
import {
  CALENDAR_FEED_LIMITS,
  CALENDAR_FEED_PREFIX,
  publicCalendarPath,
  type CalendarFeedCreated,
  type CalendarFeedRow,
  type CalendarFeedScope,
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
}

/** How seldom a fetch is written down: a calendar fetches every hour or so, and the list shows the day. */
const TOUCH_MS = 60 * 60_000;

const feedRow = (r: Row): CalendarFeedRow => ({
  id: String(r.id),
  name: String(r.name),
  scope: r.scope === 'mine' ? 'mine' : 'all',
  orgName: String(r.org_name),
  createdAt: Number(r.created_at),
  lastUsedAt: r.last_used_at === null ? null : Number(r.last_used_at),
});

export class CalendarFeedService {
  constructor(
    private sql: GlobalSql,
    private now: () => number,
  ) {}

  /** A user's links in every organisation, newest first. */
  async list(userId: string): Promise<CalendarFeedRow[]> {
    const rows = await this.sql.all(
      `SELECT f.id, f.name, f.scope, f.created_at, f.last_used_at, o.name AS org_name FROM calendar_feeds f JOIN orgs o ON o.id = f.org_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC, f.id`,
      [userId],
    );
    return rows.map(feedRow);
  }

  /** A new link of the user's in `orgId`, at most CALENDAR_FEED_LIMITS.feedsPerUser; `forbidden` unless they are a member there. */
  async create(userId: string, orgId: string, name: string, scope: CalendarFeedScope, language: 'sv' | 'en'): Promise<CalendarFeedCreated | 'forbidden' | 'limit'> {
    const [m] = await this.sql.all('SELECT o.name FROM memberships m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = ? AND m.org_id = ?', [userId, orgId]);
    if (!m) return 'forbidden';
    const id = newRowId();
    const secret = newSecret(CALENDAR_FEED_PREFIX);
    const now = this.now();
    // One statement checks the cap and inserts, so two at once cannot pass it.
    const n = await this.sql.run(
      `INSERT INTO calendar_feeds (id, token_hash, user_id, org_id, name, scope, language, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE (SELECT count(*) FROM calendar_feeds WHERE user_id = ?) < ?`,
      [id, await sha256(secret), userId, orgId, name, scope, language, now, userId, CALENDAR_FEED_LIMITS.feedsPerUser],
    );
    if (n !== 1) return 'limit';
    return { feed: { id, name, scope, orgName: String(m.name), createdAt: now, lastUsedAt: null }, secret };
  }

  /** Deletes one of the user's own links: a calendar fetching it is answered 404 from then on. */
  async remove(userId: string, feedId: string): Promise<'ok' | 'not-found'> {
    const n = await this.sql.run('DELETE FROM calendar_feeds WHERE id = ? AND user_id = ?', [feedId, userId]);
    return n === 1 ? 'ok' : 'not-found';
  }

  /** The organisation's public link's path, with its name as it is now, or null while it is off. */
  async publicOf(orgId: string): Promise<string | null> {
    const [r] = await this.sql.all('SELECT p.token, o.name FROM public_calendars p JOIN orgs o ON o.id = p.org_id WHERE p.org_id = ?', [orgId]);
    return r ? publicCalendarPath(String(r.name), String(r.token)) : null;
  }

  /**
   * Turns the public link on (the one it had, or a new one with `replace`, the old one then answered 404) or off; the
   * link it has now, or null.
   */
  async setPublic(orgId: string, on: boolean, replace = false): Promise<string | null> {
    if (!on) {
      await this.sql.run('DELETE FROM public_calendars WHERE org_id = ?', [orgId]);
      return null;
    }
    const token = newShortSecret();
    await this.sql.run(
      `INSERT INTO public_calendars (org_id, token, created_at) VALUES (?, ?, ?) ON CONFLICT (org_id) DO ${replace ? 'UPDATE SET token = excluded.token, created_at = excluded.created_at' : 'NOTHING'}`,
      [orgId, token, this.now()],
    );
    return this.publicOf(orgId);
  }

  /**
   * Which feed a secret is: a member's own link while they are a member of its organisation (its last fetch written
   * down now and then), or an organisation's public link; null for anything else.
   */
  async resolve(secret: string): Promise<CalendarFeedTarget | null> {
    if (!secret.startsWith(CALENDAR_FEED_PREFIX)) {
      const [r] = await this.sql.all('SELECT p.org_id, o.name FROM public_calendars p JOIN orgs o ON o.id = p.org_id WHERE p.token = ?', [secret]);
      // The church's own words are Swedish so far; a public feed has none but the church's name.
      return r ? { orgId: String(r.org_id), orgName: String(r.name), scope: 'public', userId: null, language: 'sv' } : null;
    }
    const [r] = await this.sql.all(
      `SELECT f.id, f.user_id, f.org_id, f.scope, f.language, f.last_used_at, o.name FROM calendar_feeds f JOIN orgs o ON o.id = f.org_id
       JOIN memberships m ON m.user_id = f.user_id AND m.org_id = f.org_id WHERE f.token_hash = ?`,
      [await sha256(secret)],
    );
    if (!r) return null;
    const now = this.now();
    if (r.last_used_at === null || now - Number(r.last_used_at) > TOUCH_MS) await this.sql.run('UPDATE calendar_feeds SET last_used_at = ? WHERE id = ?', [now, r.id]);
    return { orgId: String(r.org_id), orgName: String(r.name), scope: r.scope === 'mine' ? 'mine' : 'all', userId: String(r.user_id), language: r.language === 'en' ? 'en' : 'sv' };
  }
}
