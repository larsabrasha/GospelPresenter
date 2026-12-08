// Calendar feeds (docs/planning.md, "Calendar feeds"): a member makes, lists and deletes their own links under Mina
// inställningar; an Admin turns the church's public link on or off, or gives it a new address, under Organisationen.
import type { Hono } from 'hono';
import { createCalendarFeedRequest, setPublicCalendarRequest, updateCalendarFeedRequest, type PublicCalendar } from '@gp/core';
import { body, fail, type AuthKit } from './kit.ts';

export function calendarFeedRoutes(app: Hono, kit: AuthKit) {
  const { accounts, withCaller, mayMakeAdmin } = kit;

  app.get(
    '/api/auth/calendar-feeds',
    withCaller(null, async (c, caller) => c.json(await accounts.calendarFeeds.list(caller.ctx.userId))),
  );

  // A link outlives the session and reads the church's notes and renters' contacts, so, as an MCP key, only from a
  // fresh sign-in or a desktop host's own window: a stolen session cannot leave a link of its own behind (Lars, 2026-12-03).
  app.post(
    '/api/auth/calendar-feeds',
    withCaller(null, async (c, caller) => {
      const a = await body(c, createCalendarFeedRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      if (!(await mayMakeAdmin(c, caller))) return fail(c, 403, 'reauth-required');
      const r = await accounts.calendarFeeds.create(caller.ctx.userId, caller.orgId, a.name, a.scope, a.language ?? 'sv', a.calendars ?? null);
      if (r === 'forbidden') return fail(c, 403, 'forbidden');
      if (r === 'limit') return fail(c, 409, 'limit');
      return c.json(r);
    }),
  );

  // What a link names changes from any session: its secret stays, and so does what a stolen session could read with it.
  app.patch(
    '/api/auth/calendar-feeds/:id',
    withCaller(null, async (c, caller) => {
      const a = await body(c, updateCalendarFeedRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      const r = await accounts.calendarFeeds.update(caller.ctx.userId, c.req.param('id')!, a);
      return r === 'not-found' ? fail(c, 404, 'not-found') : c.json(r);
    }),
  );

  app.delete(
    '/api/auth/calendar-feeds/:id',
    withCaller(null, async (c, caller) => {
      const r = await accounts.calendarFeeds.remove(caller.ctx.userId, c.req.param('id')!);
      return r === 'ok' ? c.json({ ok: true }) : fail(c, 404, 'not-found');
    }),
  );

  app.get(
    '/api/org/public-calendar',
    withCaller('ManageOrganizationSettings', async (c, caller) => c.json((await accounts.calendarFeeds.publicOf(caller.orgId)) satisfies PublicCalendar)),
  );

  app.put(
    '/api/org/public-calendar',
    withCaller('ManageOrganizationSettings', async (c, caller) => {
      const a = await body(c, setPublicCalendarRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      return c.json((await accounts.calendarFeeds.setPublic(caller.orgId, a.on, a.replace, a.calendars)) satisfies PublicCalendar);
    }),
  );
}
