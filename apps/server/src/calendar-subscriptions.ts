import { Hono, type Context } from 'hono';
import { can, dueSubscriptions, MutationError, readSubscription, safeError, storeSubscriptionFetch, subscriptionDay, type SubscriptionDue, type SubscriptionError, type SubscriptionRead } from '@gp/core';
import { currentSeq } from '@gp/sync/server';
import type { Org } from './app.ts';
import type { Caller } from './auth/index.ts';
import { fetchCalendarText } from './calendar-import.ts';
import type { WebFetch } from './picture-fetch.ts';
import { loggedId, type Log } from './server-log.ts';

// Subscribed calendars (docs/calendars.md, "Subscriptions"; Lars, 2026-12-13): the server fetches each once a day for
// every device of the church, so no device asks the other site itself (Google's holidays, a school's terms). Looked for
// each hour, by the Worker's trigger or the Node server's timer; an Admin's new or changed subscription is fetched at
// once. An address is fetched as Importera från kalender fetches one (https only, never this machine or a private
// network, 20 s), but at most 1 MB (Google's Swedish holidays are 130 kB), outside the organisation's queue; what it
// gave is written inside it, in one transaction. Reading the calendar is work on the thread, not waiting: the queue is
// free meanwhile, but the thread is not, and the 1 MB keeps that short (a year of repeats, at most 2000 events).

/** The most a subscribed calendar may be, fetched. */
const MAX_BYTES = 1024 * 1024;

/** A fetch's refusal as a subscription names it; anything else (no answer, a name with no address now) is `unreachable`. */
const REFUSALS: Record<string, SubscriptionError> = { 'invalid-url': 'refused', 'too-large': 'too-large' };

/**
 * What fetching `due` gave, read as of `day`: its events, or why there are none. An address the server will not fetch
 * (not https, not on the internet) is `refused`; a fault in reading the calendar is logged and `unreadable`.
 */
export async function fetchedAndRead(get: WebFetch, orgId: string | null, due: SubscriptionDue, day: { today: string; zone: string }, log: Log, read = readSubscription): Promise<SubscriptionRead> {
  let text: string | null;
  try {
    text = await fetchCalendarText(get, due.url, MAX_BYTES);
  } catch (e) {
    return { error: (e instanceof MutationError && REFUSALS[e.code]) || 'unreachable' };
  }
  if (text === null) return { error: 'not-a-calendar' };
  try {
    return read(text, day);
  } catch (e) {
    log({ event: 'subscription-unreadable', orgId, subscriptionId: loggedId(due.id), ...safeError(e) });
    return { error: 'unreadable' };
  }
}

/**
 * Fetches the organisation `orgId`'s subscriptions that are due at `now` (`only`: that one, due or not) and writes what each
 * gave, poking the devices when anything changed. The queue is held to read and to write, not while a calendar is
 * fetched or read. Returns how many were fetched.
 */
export async function refreshSubscriptions(org: Org, orgId: string | null, get: WebFetch, now: number, log: Log, only?: string): Promise<number> {
  const sql = async (s: string, p: unknown[]) => org.store.rows(s, p);
  const { due, day } = await org.queue.run(async () => ({ due: await dueSubscriptions(sql, now, only), day: await subscriptionDay(sql, now) }));
  for (const d of due) {
    const read = await fetchedAndRead(get, orgId, d, day, log);
    await org.queue.run(async () => {
      const before = currentSeq(org.store);
      await org.store.transaction(() => storeSubscriptionFetch(sql, d, now, read));
      const after = currentSeq(org.store);
      // A change no device made: '' is no device's id (each sends its own), so every device is poked.
      if (after > before) org.poke.changed('', after);
    });
  }
  return due.length;
}

/** `POST /api/calendar-subscriptions/refresh` {id}: an Admin's subscription fetched now, as it is added or its address changed. */
export function calendarSubscriptionRoutes(resolve: (c: Context) => Promise<{ caller: Caller; org: Org } | Response>, get: WebFetch, log: Log) {
  const app = new Hono();
  app.post('/api/calendar-subscriptions/refresh', async (c) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    // The body is read before any answer: under Miniflare, a 403 that left it unread closed the connection, and the
    // next request on it failed (3 runs in 10, none once read).
    const { id } = ((await c.req.json().catch(() => null)) ?? {}) as { id?: unknown };
    if (!can(r.caller.ctx.role, 'ManageOrganizationSettings')) return c.json({ error: 'forbidden' }, 403);
    if (typeof id !== 'string' || !id || id.length > 100) return c.json({ error: 'invalid-args' }, 400);
    return c.json({ fetched: await refreshSubscriptions(r.org, r.caller.orgId, get, Date.now(), log, id) });
  });
  return app;
}

/**
 * The Node server's timer for the subscribed calendars due of every organisation (`orgIds`): a minute after the start,
 * then every `everyMs` (none at 0), and `refreshAll` at once. One run at a time: a timer that fires while one is still fetching joins it. One
 * organisation that fails, to open or to fetch, is logged and the next goes on; nothing it throws leaves the timer.
 */
export function refreshEveryHour(orgIds: () => Promise<string[]>, openOrg: (id: string) => Org, get: WebFetch, log: Log, everyMs: number) {
  let refreshing: Promise<void> | null = null;
  const once = async () => {
    let ids: string[];
    try {
      ids = await orgIds();
    } catch (e) {
      return log({ event: 'subscriptions-failed', ...safeError(e) });
    }
    for (const id of ids)
      try {
        await refreshSubscriptions(openOrg(id), id, get, Date.now(), log);
      } catch (e) {
        log({ event: 'subscriptions-failed', orgId: id, ...safeError(e) });
      }
  };
  const refreshAll = () => (refreshing ??= once().finally(() => (refreshing = null)));
  const run = () => void refreshAll().catch(() => undefined);
  const timers = everyMs > 0 ? [setTimeout(run, 60_000), setInterval(run, everyMs)] : [];
  for (const t of timers) t.unref();
  return { timers, refreshAll };
}
