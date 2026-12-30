// Errors a signed-in client caught nothing for, written to the server's log beside its own events (docs/cloudflare.md,
// "Logs"): on Cloudflare its Workers Logs, on Node stderr. Nothing is stored.
import type { Hono } from 'hono';
import { clientErrorReportSchema, safeBrowser, safeReport } from '@gp/core';
import { THROTTLE } from '../global/index.ts';
import { body, fail, type AuthKit } from './kit.ts';

export function clientErrorRoutes(app: Hono, kit: AuthKit) {
  const { log, accounts, tooMany } = kit;
  app.post(
    '/api/client-errors',
    kit.withCaller(null, async (c, caller) => {
      const report = await body(c, clientErrorReportSchema);
      if (!report) return fail(c, 400, 'invalid-request');
      const locked = await accounts.throttle.count([`client-error:${caller.ctx.userId}`], THROTTLE.clientError);
      if (locked) return tooMany(locked);
      // Cleaned here too: an older device sends the error's own text. Never which user, only their organisation.
      const { kind, ...safe } = safeReport(report);
      log({ event: kind ?? 'client-error', orgId: caller.orgId, paired: caller.paired, browser: safeBrowser(c.req.header('user-agent')), ...safe });
      return c.json({ ok: true });
    }),
  );
}
