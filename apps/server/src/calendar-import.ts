import { Hono, type Context } from 'hono';
import { can, MutationError } from '@gp/core';
import type { Caller } from './auth/index.ts';
import type { WebFetch } from './picture-fetch.ts';

// Importera från kalender (docs/planning.md, "Import from a calendar"): a browser may not read another site's
// calendar, so the server fetches the address for a member who may add events, by the checks MCP's pictures are
// fetched by (https only, never this machine or a private network, a redirect only to such an address), and gives the
// text back; the device reads it (`eventsFromIcs`). Stateless: it reads and writes nothing of the organisation's.

/** The largest calendar fetched: a church's ten years of events is a few hundred kB. */
const MAX_BYTES = 5 * 1024 * 1024;

/** `fetchFor` is the runtime's fetch for a request (a Worker's test build reads its env for the loopback). */
export function calendarImportRoutes(resolve: (c: Context) => Promise<{ caller: Caller } | Response>, fetchFor: (c: Context) => WebFetch) {
  const app = new Hono();
  app.post('/api/calendar-import', async (c) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    if (!can(r.caller.ctx.role, 'ManageEvents')) return c.json({ error: 'forbidden' }, 403);
    const { url } = ((await c.req.json().catch(() => null)) ?? {}) as { url?: unknown };
    if (typeof url !== 'string' || url.length > 2000 || !URL.canParse(url)) return c.json({ error: 'invalid-url' }, 400);
    try {
      const text = new TextDecoder().decode(await fetchFor(c)(url, { accept: 'text/calendar, */*;q=0.5', maxBytes: MAX_BYTES }));
      if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) return c.json({ error: 'not-a-calendar' }, 422);
      return c.json({ text });
    } catch (e) {
      if (e instanceof MutationError) return c.json({ error: e.code, detail: e.message }, e.code === 'too-large' ? 413 : 422);
      throw e;
    }
  });
  return app;
}
