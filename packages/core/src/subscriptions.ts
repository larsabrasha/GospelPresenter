// A subscribed calendar's events as the server writes them (docs/calendars.md, "Subscriptions"; Lars, 2026-12-13): once
// a day the server fetches each subscription's address for every device, so no device asks the other site itself, and
// writes what it read here. The events from today are what the address says now; those past stay as last read, for a
// week looked back at, until a year has gone. A row read the same as before is left alone, so a day's fetch sends the
// devices only what changed. A fetch that fails keeps what was read before and names what failed.
//
// The server reads the church's day and zone (`subscriptionDay`) and writes (`storeSubscriptionFetch`) in the organisation's
// queue, and reads the text (`readSubscription`) outside it, so a large calendar holds up no sync or live change.
import { EVENT_LIMITS } from './calendar.ts';
import { eventsFromIcs } from './ics-events.ts';
import { NotACalendarError } from './ics-read.ts';
import { FIELD_RULES } from './mutation.ts';
import type { RunSql } from './views/sql.ts';
import { dayIn, TIME_ZONE_SETTING, timeZoneOf } from './time-zone.ts';

const DAY_MS = 86_400_000;
/** How often a subscription is fetched: once a day, looked for each hour, so a little less than a day. */
const FETCH_EVERY_MS = DAY_MS - 30 * 60_000;
/** How long a past event of a subscription is kept. */
const KEEP_PAST_DAYS = 366;
/** The most events one subscription keeps from a fetch. */
const MAX_EVENTS = 2000;

/**
 * Why a fetch gave nothing, as the subscription's row names it: the server would not fetch its address (not https, or
 * not on the internet), it was larger than the server takes, it did not answer, it answered with no calendar, or the
 * calendar could not be read.
 */
export type SubscriptionError = 'refused' | 'too-large' | 'unreachable' | 'not-a-calendar' | 'unreadable';

/** A subscription the server is to fetch: its id and address. */
export type SubscriptionDue = { id: string; url: string };

/** An event of a subscribed calendar as read, before its id is the subscription's. */
type ReadEvent = { id: string; title: string; date: string; time: string | null; endDate: string | null; endTime: string | null; place: string | null; description: string | null };

/** What a fetch gave, read: the day it was read on and its events, or why there are none. */
export type SubscriptionRead = { today: string; events: ReadEvent[] } | { error: SubscriptionError };

/** The subscriptions to fetch at `now`: those never fetched and those fetched a day ago or more; `only` whenever. */
export async function dueSubscriptions(sql: RunSql, now: number, only?: string): Promise<SubscriptionDue[]> {
  const rows = only
    ? await sql('SELECT id, url FROM calendar_subscriptions WHERE id = ?', [only])
    : await sql('SELECT id, url FROM calendar_subscriptions WHERE fetched_at IS NULL OR fetched_at <= ? ORDER BY id', [now - FETCH_EVERY_MS]);
  return rows.map(([id, url]) => ({ id: String(id), url: String(url) }));
}

/** The church's time zone, which a subscribed calendar's times are put in, and the day it is there at `now`. */
export async function subscriptionDay(sql: RunSql, now: number): Promise<{ today: string; zone: string }> {
  const [row] = await sql('SELECT value FROM org_settings WHERE id = ?', [TIME_ZONE_SETTING]);
  const zone = timeZoneOf(row?.[0]);
  return { today: dayIn(zone, now), zone };
}

/**
 * The events of a calendar's text from `today` in `zone`, cut to fit; a text that holds no calendar is
 * `not-a-calendar`. Anything else thrown is a fault in reading it, thrown on for the caller to log.
 */
export function readSubscription(text: string, { today, zone }: { today: string; zone: string }): SubscriptionRead {
  let read;
  try {
    read = eventsFromIcs(text, { today, zone }).events;
  } catch (e) {
    if (e instanceof NotACalendarError) return { error: 'not-a-calendar' };
    throw e;
  }
  const cut = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);
  const events = read.slice(0, MAX_EVENTS).map((e) => ({
    id: e.id,
    title: e.title.slice(0, EVENT_LIMITS.title),
    date: e.date,
    time: e.time,
    endDate: e.endDate,
    endTime: e.endTime,
    place: cut(e.place, FIELD_RULES.location.max),
    description: cut(e.description, FIELD_RULES.description.max),
  }));
  return { today, events };
}

const daysBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);

/**
 * Writes what the fetch of `due` at `now` gave, read: its events, or why there were none. Nothing when the subscription
 * is gone or has another address now (changed while it was fetched). Run in one transaction.
 */
export async function storeSubscriptionFetch(sql: RunSql, due: SubscriptionDue, now: number, read: SubscriptionRead) {
  const [row] = await sql('SELECT url FROM calendar_subscriptions WHERE id = ?', [due.id]);
  if (!row || row[0] !== due.url) return;
  if ('error' in read) return void (await sql('UPDATE calendar_subscriptions SET fetched_at = ?, error = ? WHERE id = ?', [now, read.error, due.id]));
  const ids = read.events.map((e) => `${due.id}~${e.id}`);
  // The coming events the address no longer has, and the past ones older than a year.
  await sql(
    `DELETE FROM subscribed_events WHERE subscription_id = ? AND (COALESCE(end_date, date) < ?
       OR (COALESCE(end_date, date) >= ? AND id NOT IN (SELECT value FROM json_each(?))))`,
    [due.id, daysBefore(read.today, KEEP_PAST_DAYS), read.today, JSON.stringify(ids)],
  );
  for (const [i, e] of read.events.entries())
    await sql(
      `INSERT INTO subscribed_events (id, subscription_id, title, date, time, end_date, end_time, place, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET title = excluded.title, date = excluded.date, time = excluded.time, end_date = excluded.end_date,
         end_time = excluded.end_time, place = excluded.place, description = excluded.description
       WHERE (title, date, time, end_date, end_time, place, description) IS NOT
         (excluded.title, excluded.date, excluded.time, excluded.end_date, excluded.end_time, excluded.place, excluded.description)`,
      [ids[i], due.id, e.title, e.date, e.time, e.endDate, e.endTime, e.place, e.description],
    );
  await sql('UPDATE calendar_subscriptions SET fetched_at = ?, error = NULL WHERE id = ?', [now, due.id]);
}
