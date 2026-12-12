// Everyone's sessions, for a Superadmin in superadminläge (Lars, 2026-12-12; docs/accounts-and-roles.md): every way
// into an account, one user's or one organisation's or all, which are in use now, and ending them. Each ending is
// logged in the Superadmins' log, which the organisation does not see.
import type { Hono } from 'hono';
import type { AdminSessions } from '@gp/core';
import { fail, type AuthKit } from './kit.ts';

export function adminSessionRoutes(app: Hono, kit: AuthKit) {
  const { accounts, withCaller, liveSessionsChanged } = kit;

  app.get(
    '/api/admin/sessions',
    withCaller('ManageOrganizations', async (c, caller) => {
      const userId = c.req.query('user') || undefined;
      const orgId = c.req.query('org') || undefined;
      return c.json({ sessions: await accounts.sessions.listAny({ userId, orgId }, caller.sessionId) } satisfies AdminSessions);
    }),
  );

  // As the user signing out on that device would (SessionService.revoke): never the Superadmin's own sign-in, which
  // they end by signing out.
  app.delete(
    '/api/admin/sessions/:id',
    withCaller('ManageOrganizations', async (c, caller) => {
      const owner = await accounts.sessions.owner(c.req.param('id')!);
      if (!owner) return fail(c, 404, 'not-found');
      if (owner.signIn === (await accounts.sessions.owner(caller.sessionId))?.signIn) return fail(c, 409, 'current-session');
      const r = await accounts.sessions.revoke(owner.userId, c.req.param('id')!);
      if (r === 'not-found') return fail(c, 404, 'not-found');
      for (const orgId of r.orgIds) liveSessionsChanged(c, orgId, owner.userId);
      await accounts.emails.audit(caller.ctx.userId, 'session-ended', owner.userId, caller.orgId);
      return c.json({ ok: true });
    }),
  );

  /** Logga ut överallt: every sign-in of the user's, the Superadmin's own kept when it is theirs. */
  app.delete(
    '/api/admin/users/:id/sessions',
    withCaller('ManageOrganizations', async (c, caller) => {
      const userId = c.req.param('id')!;
      const own = userId === caller.ctx.userId ? ((await accounts.sessions.owner(caller.sessionId))?.signIn ?? null) : null;
      const orgIds = await accounts.sessions.revokeAll(userId, own);
      for (const orgId of orgIds) liveSessionsChanged(c, orgId, userId);
      await accounts.emails.audit(caller.ctx.userId, 'sessions-ended', userId, caller.orgId);
      return c.json({ ok: true });
    }),
  );

  /** An assistant's key, as its owner deletes it under Mina inställningar. */
  app.delete(
    '/api/admin/assistants/:id',
    withCaller('ManageOrganizations', async (c, caller) => {
      const userId = await accounts.sessions.keyOwner(c.req.param('id')!);
      if (!userId) return fail(c, 404, 'not-found');
      if ((await accounts.mcpKeys.remove(userId, c.req.param('id')!)) !== 'ok') return fail(c, 404, 'not-found');
      await accounts.emails.audit(caller.ctx.userId, 'assistant-removed', userId, caller.orgId);
      return c.json({ ok: true });
    }),
  );
}
