// The calendars the church subscribes to (docs/calendars.md, "Subscriptions"): the list an Admin keeps, and their events
// as rows of the start page's Lista, Tabell and Vecka, beside the church's own, for nobody to change.
import { argsOf } from './serde.ts';
import type { RunSql } from './sql.ts';

/**
 * `calendarSubscriptionsView`: the subscriptions by name, each with its address, colour, when the server last fetched it
 * and what failed then (null when it was read), and how many events it has from `today` on (`YYYY-MM-DD`, optional).
 */
export async function calendarSubscriptionsView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const today = typeof a.today === 'string' ? a.today : '';
  const rows = await sql(
    `SELECT s.id, s.name, s.url, s.color, s.fetched_at, s.error,
       (SELECT count(*) FROM subscribed_events e WHERE e.subscription_id = s.id AND COALESCE(e.end_date, e.date) >= ?)
     FROM calendar_subscriptions s ORDER BY s.name, s.id`,
    [today],
  );
  return rows.map(([id, name, url, color, fetchedAt, error, events]) => ({
    id: String(id),
    name: String(name),
    url: String(url),
    color: Number(color),
    fetchedAt: typeof fetchedAt === 'number' ? fetchedAt : null,
    error: typeof error === 'string' ? error : null,
    events: Number(events),
  }));
}

/**
 * The subscribed events on the days `days` names (over `e.date` and `e.end_date`), in `order`, as an event's row is
 * read (calendar.ts), marked `subscribed`, their calendar the subscription: no rooms, fields, presentation or note.
 */
export async function subscribedRows(sql: RunSql, days: string, order: string, params: unknown[]) {
  const rows = await sql(`SELECT e.id, e.title, e.date, e.time, e.end_date, e.end_time, e.place, e.description, e.subscription_id FROM subscribed_events e WHERE ${days} ORDER BY ${order}`, params);
  return rows.map(([id, title, date, time, endDate, endTime, place, description, subscriptionId]) => {
    const words = [title, place, description].filter((w) => typeof w === 'string' && w);
    return {
      id,
      title,
      date,
      time,
      endDate,
      endTime,
      place,
      rooms: [] as { id: string; name: string }[],
      where: place ?? null,
      description,
      note: null,
      visibility: 'hidden',
      presentation: null,
      updatedAt: null,
      renter: null,
      renterContact: null,
      weekday: null,
      calendarId: String(subscriptionId),
      subscribed: true,
      persons: [] as string[],
      search: words.join(' ').toLocaleLowerCase('sv'),
    };
  });
}

type Dated = { e: { date: unknown; time: unknown; title: unknown } };
const text = (v: unknown) => (typeof v === 'string' ? v : '');
/** -1, 0 or 1 as the texts sort by their code points, as SQLite's ORDER BY sorts them. */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The church's rows and the subscribed ones together, in a view's order: by day, time and title; the past newest first. */
export function inOrder<T extends Dated>(rows: T[], past: boolean): T[] {
  const by = (x: T, y: T) => cmp(text(x.e.date), text(y.e.date)) || cmp(text(x.e.time), text(y.e.time));
  return rows.toSorted((x, y) => (past ? -by(x, y) : by(x, y)) || cmp(text(x.e.title), text(y.e.title)));
}
