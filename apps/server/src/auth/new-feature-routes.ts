// The new features over HTTP (docs/new-features.md): a Superadmin's choices of whom each is on for, one change a call,
// and what is on for a page nobody is signed in on. A signed-in person's own come with `/api/auth/me`.
import type { Context, Hono } from 'hono';
import { newFeatureChoiceRequest, type NewFeatureKind, type NewFeaturesAnswer } from '@gp/core';
import { tooManyAttempts } from '../global/index.ts';
import { ScreenRegistry } from '../screens.ts';
import { lookupThrottled, WatchRegistry } from '../watch.ts';
import { body, fail, type AuthKit } from './kit.ts';

export function newFeatureRoutes(app: Hono, kit: AuthKit) {
  const { accounts, deps, withCaller } = kit;
  const choices = accounts.newFeatureChoices;

  app.get(
    '/api/new-feature-choices',
    withCaller('ManageOrganizations', async (c) => c.json(await choices.all())),
  );

  app.get(
    '/api/new-feature-targets',
    withCaller('ManageOrganizations', async (c) => c.json(await choices.targets())),
  );

  /** One feature as it is now: what its page shows, and the answer to each change of it. */
  const answer = async (c: Context, feature: string) => {
    const now = await choices.one(feature);
    return now ? c.json(now) : fail(c, 404, 'not-found');
  };

  app.get(
    '/api/new-feature-choices/:feature',
    withCaller('ManageOrganizations', async (c) => answer(c, c.req.param('feature')!)),
  );

  app.put(
    '/api/new-feature-choices/:feature',
    withCaller('ManageOrganizations', async (c, caller) => {
      const feature = c.req.param('feature')!;
      if (!choices.knows(feature)) return fail(c, 404, 'not-found');
      const a = await body(c, newFeatureChoiceRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      return (await choices.choose(caller.ctx.userId, feature, a)) ? answer(c, feature) : fail(c, 404, 'not-found');
    }),
  );

  // Ta bort alla val: of a name this server does not know too, whose choices do nothing.
  app.delete(
    '/api/new-feature-choices/:feature',
    withCaller('ManageOrganizations', async (c, caller) => {
      const feature = c.req.param('feature')!;
      if (!(await choices.one(feature))) return fail(c, 404, 'not-found');
      await choices.removeAll(caller.ctx.userId, feature);
      return choices.knows(feature) ? answer(c, feature) : c.json(null);
    }),
  );

  const remove = (kindOf: (c: Context) => NewFeatureKind | null) =>
    withCaller('ManageOrganizations', async (c, caller) => {
      const feature = c.req.param('feature')!;
      const kind = kindOf(c);
      if (!kind || !choices.knows(feature)) return fail(c, 404, 'not-found');
      await choices.remove(caller.ctx.userId, feature, kind, c.req.param('id') ?? null);
      return answer(c, feature);
    });
  app.delete('/api/new-feature-choices/:feature/everyone', remove(() => 'everyone'));
  app.delete('/api/new-feature-choices/:feature/:kind/:id', remove((c) => (['org', 'user'] as const).find((k) => k === c.req.param('kind')) ?? null));

  /**
   * What is on for a page nobody is signed in on: for everyone, and in the organisation of the public output (`watch`),
   * saved screen (`display`), paired screen (`screen`) or kiosk (`kiosk`) it names, as its own routes find it. Never a
   * plan, nor whom anything is on for. A name that is nobody's answers as none, so it tells nothing of itself.
   */
  app.get('/api/new-features', async (c) => {
    const orgId = await orgOf(c);
    if (orgId instanceof Response) return orgId;
    return c.json({ newFeatures: [...(await (orgId ? accounts.newFeaturesFor({ orgId }) : accounts.newFeaturesForAll()))] } satisfies NewFeaturesAnswer);
  });

  const orgOf = async (c: Context): Promise<string | null | Response> => {
    for (const kind of ['watch', 'display'] as const) {
      const code = c.req.query(kind);
      if (!code) continue;
      const t = await lookupThrottled(new WatchRegistry(accounts.sql, accounts.now), accounts, code, deps.clientAddress(c), kind);
      return t && 'lockedUntil' in t ? tooManyAttempts(t.lockedUntil, accounts.now()) : (t?.orgId ?? null);
    }
    const screen = c.req.query('screen');
    if (screen) return (await new ScreenRegistry(accounts.sql, accounts.now).orgOf(screen))?.orgId ?? null;
    const kiosk = c.req.query('kiosk');
    return kiosk ? ((await accounts.kiosks.guestTarget(kiosk))?.orgId ?? null) : null;
  };
}
