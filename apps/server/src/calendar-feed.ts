// A calendar feed's address (docs/planning.md, "Calendar feeds"), fetched by a calendar app with no session, the secret
// its credential: a member's own, `GET /api/calendar/{secret}.ics`; the church's public one, `GET /cal/{name}-{secret}.ics`,
// the name only to read. `resolve` finds which feed the secret is and its organisation (on Node from the global
// database, in an organisation's Durable Object from the Worker's headers); the core writes the iCal
// (views/calendar-feed.ts) in the organisation's queue, from one state of its data.
import { Hono, type Context } from 'hono';
import type { Org } from './app.ts';
import type { CalendarFeedTarget } from './global/calendar-feeds.ts';

/** The secret of a member's feed's file name, `gpcal_….ics`; null for any other name. */
const memberSecret = (file: string): string | null => (/^gpcal_[A-Za-z0-9_-]{43}\.ics$/.test(file) ? file.slice(0, -4) : null);

/** The secret of a public feed's file name, `{name}-{16 letters and digits}.ics`, whatever name stands first; null for any other. */
const publicSecret = (file: string): string | null => /^(?:[a-z0-9-]*-)?([A-Za-z0-9]{16})\.ics$/.exec(file)?.[1] ?? null;

/** The feed paths, each with how its file name gives the secret. */
export const FEED_ROUTES = [
  ['/api/calendar/:file', memberSecret],
  ['/cal/:file', publicSecret],
] as const;

/**
 * `appUrl`: the app's address, where an event's link in a member's feed points; unset, the address the calendar app
 * fetched from, which behind a proxy may not be the one a person opens.
 */
export function calendarFeedServeRoutes(resolve: (c: Context, secret: string) => Promise<{ org: Org; feed: CalendarFeedTarget } | null>, appUrl?: string | null) {
  const app = new Hono();
  for (const [path, secretOf] of FEED_ROUTES) {
    app.get(path, async (c) => {
      const secret = secretOf(c.req.param('file')!);
      const r = secret ? await resolve(c, secret) : null;
      if (!r) return c.json({ error: 'not-found' }, 404);
      const { org, feed } = r;
      const args = { scope: feed.scope, userId: feed.userId, orgName: feed.orgName, language: feed.language, calendars: feed.calendars ?? null, baseUrl: appUrl || new URL(c.req.url).origin, now: Date.now() };
      const ics = await org.queue.run(() => org.store.core.view<string>('calendarFeedView', args, org.store.rows));
      // Never kept by a cache between: a deleted link must stop at once, and an event changed show at the next fetch.
      return c.body(ics, 200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store', 'content-disposition': 'inline; filename="calendar.ics"' });
    });
  }
  return app;
}
