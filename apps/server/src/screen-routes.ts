import { Hono, type Context } from 'hono';
import { can, DISPLAY_CODE, SCREEN_ID, SCREEN_PIN, SCREEN_TOKEN, type LiveScreen } from '@gp/core';
import type { Org } from './app.ts';
import type { Caller } from './auth/index.ts';
import { addressPrefix, THROTTLE, tooManyAttempts, type Accounts } from './global/index.ts';
import type { ScreenRegistry } from './screens.ts';

// Pairing a temporary screen (spec 04 §5, §8; LIVE-R28). The TV asks for its
// code anonymously; an operator who may present pairs it, by that code or by
// a QR token the TV opens, for one live session. An Admin may instead save it,
// by the same code, as one of the organisation's devices (§7b, LIVE-R70).

interface Deps {
  screens: ScreenRegistry;
  accounts: Pick<Accounts, 'throttle' | 'now'>;
  clientAddress: (c: Context) => string;
}

/**
 * `POST /api/screen` (anonymous): the TV's code, or that it is paired. With
 * the id the tab kept, the same screen; with a QR token, a new screen paired
 * at once. Handing out a code counts against the address, a new code for a
 * screen whose code ran out too, and so does a wrong token, so one machine
 * cannot fill the table nor hold the codes; one network holds at most
 * PINS_PER_NETWORK codes at once (429 past them, the TV asking again).
 */
export function screenStartRoutes(deps: Deps) {
  const app = new Hono();
  app.post('/api/screen', async (c) => {
    const a = ((await c.req.json().catch(() => null)) ?? {}) as { id?: unknown; token?: unknown };
    const id = typeof a.id === 'string' && SCREEN_ID.test(a.id) ? a.id : null;
    const token = typeof a.token === 'string' ? a.token : null;
    const client = deps.clientAddress(c);
    const address = `screen:${client}`;
    const locked = await deps.accounts.throttle.lockedUntil([address]);
    if (locked) return tooManyAttempts(locked, deps.accounts.now());
    if (token !== null) {
      const paired = SCREEN_TOKEN.test(token) ? await deps.screens.startWithToken(token) : null;
      if (!paired) {
        await deps.accounts.throttle.fail(address, THROTTLE.screen);
        return c.json({ error: 'token-invalid' }, 400);
      }
      return c.json({ id: paired, paired: true });
    }
    const started = await deps.screens.start(id, addressPrefix(client, 24));
    if (started === 'no-free-code') return c.json({ error: started }, 503);
    if (started === 'too-many') return c.json({ error: 'too-many-screens' }, 429);
    if (started.issued) await deps.accounts.throttle.fail(address, THROTTLE.screen); // a code handed out, not the tab's own again
    return c.json(started.screen);
  });
  return app;
}

/**
 * The operator's side, under `/api/live/` so it reaches the organisation's
 * runtime: pair by code, make a QR token, and learn when a TV used it. Each
 * pairs for `sessionId`, which must be live here.
 */
export function screenPairRoutes(resolve: (c: Context) => Promise<{ caller: Caller; org: Org } | Response>, deps: Deps) {
  const app = new Hono();
  type LiveOrg = Org & { live: NonNullable<Org['live']> };
  const withOrg = async (c: Context) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    if (!can(r.caller.ctx.role, 'ManagePresentations') || !r.org.live) return c.json({ error: 'forbidden' }, 403);
    return r as { caller: Caller; org: LiveOrg };
  };
  const add = (r: { caller: Caller; org: LiveOrg }, id: string, sessionId: string) => r.org.queue.run(async () => r.org.live.addScreen(id, sessionId, r.caller.ctx.userId));
  // A paired screen no session takes in: its TV, which may already follow it, starts again with a new code.
  const drop = (org: LiveOrg, id: string) => org.queue.run(async () => org.live.dropScreen(id));
  const sessionOf = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : null);

  /**
   * A typed code, tried by `attempt` unless the caller is locked out. Twenty wrong guesses lock the address (shared with
   * setup tokens and device pairing codes), and the user and the organisation too: a code is four digits and any
   * organisation's, so one with many addresses is held back as well. A Response when locked or wrong.
   */
  const guessed = async <T>(c: Context, caller: Caller, attempt: () => Promise<T | null>): Promise<T | Response> => {
    const keys = [`address:${deps.clientAddress(c)}`, `screen-pin-user:${caller.ctx.userId}`, `screen-pin-org:${caller.orgId}`];
    const locked = await deps.accounts.throttle.lockedUntil(keys);
    if (locked) return tooManyAttempts(locked, deps.accounts.now());
    const got = await attempt();
    if (got !== null) return got;
    await deps.accounts.throttle.fail(keys, THROTTLE.address);
    return c.json({ error: 'pin-invalid' }, 400);
  };

  app.post('/api/live/screens/claim', async (c) => {
    const r = await withOrg(c);
    if (r instanceof Response) return r;
    const a = ((await c.req.json().catch(() => null)) ?? {}) as { pin?: unknown; sessionId?: unknown };
    const sessionId = sessionOf(a.sessionId);
    if (typeof a.pin !== 'string' || !SCREEN_PIN.test(a.pin) || !sessionId) return c.json({ error: 'invalid-request' }, 400);
    const pin = a.pin;
    const id = await guessed(c, r.caller, () => deps.screens.claimPin(pin, r.caller.orgId));
    if (id instanceof Response) return id;
    const screen = await add(r, id, sessionId);
    if (!screen) {
      await drop(r.org, id);
      return c.json({ error: 'not-live' }, 409);
    }
    return c.json({ screen } satisfies { screen: LiveScreen });
  });

  // Lägg till enhet with the four digits a TV at /display shows (spec 04 LIVE-R70): the TV becomes the saved screen
  // `code`, whose `displays` row the Admin's client makes next. No live session needed, as a saved screen is the
  // organisation's; a wrong code counts as a temporary screen's does.
  app.post('/api/live/screens/save', async (c) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    if (!can(r.caller.ctx.role, 'ManageRemoteDisplays')) return c.json({ error: 'forbidden' }, 403);
    const a = ((await c.req.json().catch(() => null)) ?? {}) as { pin?: unknown; code?: unknown };
    const { pin, code } = a;
    if (typeof pin !== 'string' || !SCREEN_PIN.test(pin) || typeof code !== 'string' || !DISPLAY_CODE.test(code)) return c.json({ error: 'invalid-request' }, 400);
    const saved = await guessed(c, r.caller, async () => ((await deps.screens.savePin(pin, r.caller.orgId, code)) ? true : null));
    return saved instanceof Response ? saved : c.json({ ok: true });
  });

  // Lägg till enhet closed before the TV was named: Esc cancels, so the TV is let go and shows a new code.
  app.post('/api/live/screens/save/cancel', async (c) => {
    const r = await resolve(c);
    if (r instanceof Response) return r;
    if (!can(r.caller.ctx.role, 'ManageRemoteDisplays')) return c.json({ error: 'forbidden' }, 403);
    const { code } = ((await c.req.json().catch(() => null)) ?? {}) as { code?: unknown };
    if (typeof code !== 'string' || !DISPLAY_CODE.test(code)) return c.json({ error: 'invalid-request' }, 400);
    await deps.screens.unsave(r.caller.orgId, code);
    return c.json({ ok: true });
  });

  app.post('/api/live/screens/token', async (c) => {
    const r = await withOrg(c);
    if (r instanceof Response) return r;
    return c.json(await deps.screens.newToken(r.caller.orgId));
  });

  app.get('/api/live/screens/token/:token', async (c) => {
    const r = await withOrg(c);
    if (r instanceof Response) return r;
    const sessionId = sessionOf(c.req.query('session'));
    if (!sessionId) return c.json({ error: 'invalid-request' }, 400);
    const id = await deps.screens.tokenUsed(c.req.param('token'), r.caller.orgId);
    if (!id) return c.json({ screen: null });
    const screen = await add(r, id, sessionId);
    if (!screen) {
      await drop(r.org, id);
      return c.json({ error: 'not-live' }, 409);
    }
    return c.json({ screen } satisfies { screen: LiveScreen });
  });

  app.delete('/api/live/screens/token/:token', async (c) => {
    const r = await withOrg(c);
    if (r instanceof Response) return r;
    // A TV that used the token since the dialog last asked was scanned on purpose: it is taken in for the
    // session, as the poll would have, and the dialog switches it on. Without a live session it starts again.
    const used = await deps.screens.dropToken(c.req.param('token'), r.caller.orgId);
    if (!used) return c.json({ screen: null });
    const known = await r.org.queue.run(async () => r.org.live.screen(used));
    if (known) return c.json({ screen: known });
    const sessionId = sessionOf(c.req.query('session'));
    const screen = sessionId ? await add(r, used, sessionId) : null;
    if (!screen) {
      await drop(r.org, used);
      return c.json({ screen: null });
    }
    return c.json({ screen } satisfies { screen: LiveScreen });
  });

  return app;
}
