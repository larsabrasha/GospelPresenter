// One's own sessions (D23, docs/sign-in-and-pairing.md): the devices signed in as the caller, under Mina inställningar,
// and signing one of them out.
import type { Hono } from 'hono';
import type { OwnSessions } from '@gp/core';
import { fail, type AuthKit } from './kit.ts';

export function sessionRoutes(app: Hono, kit: AuthKit) {
  const { accounts, withCaller, liveSessionsChanged, mayMakeAdmin } = kit;

  app.get(
    '/api/auth/sessions',
    withCaller(null, async (c, caller) =>
      c.json({ sessions: await accounts.sessions.list(caller.ctx.userId, caller.sessionId), mayEnd: !caller.paired } satisfies OwnSessions),
    ),
  );

  // As signing out on that device would: its next request is refused, and its live sockets are checked at once. A
  // paired device was signed in by whoever paired it, not by the user, so it signs no other device out (the host's own
  // window least of all, which then needs Google or a passkey again). As making an Admin, only from a fresh sign-in or
  // a desktop host's own window: a stolen session cannot keep the owner's new sign-ins out.
  app.delete(
    '/api/auth/sessions/:id',
    withCaller(null, async (c, caller) => {
      if (caller.paired) return fail(c, 403, 'forbidden');
      if (!(await mayMakeAdmin(c, caller))) return fail(c, 403, 'reauth-required');
      const r = await accounts.sessions.revoke(caller.ctx.userId, c.req.param('id')!);
      if (r === 'not-found') return fail(c, 404, 'not-found');
      for (const orgId of r.orgIds) liveSessionsChanged(c, orgId, caller.ctx.userId);
      return c.json({ ok: true });
    }),
  );
}
