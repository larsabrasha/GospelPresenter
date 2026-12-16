// Kiosks (spec 01 "Kiosk", AUTH-R20–R22; docs/kiosk.md): the kiosk asks for a code and collects its token, an Admin
// adds it by the code, lists, renames and disconnects the organisation's kiosks, a member reads one's name, and the
// kiosk asks who it is.
import type { Context, Hono } from 'hono';
import { checkKioskRequest, claimKioskRequest, KIOSK_SECRET, kioskRoomRequest, renameKioskRequest } from '@gp/core';
import { THROTTLE } from '../global/index.ts';
import { authenticate, type Caller } from './caller.ts';
import { body, fail, type AuthKit } from './kit.ts';

export function kioskRoutes(app: Hono, kit: AuthKit) {
  const { accounts, withCaller, mayMakeAdmin, tooMany, deps, liveSessionsChanged } = kit;

  // The kiosk's own ask, anonymous, every 2 s while not added (AUTH-R20). A code handed out counts against the address
  // as a temporary screen's does (LIVE-R28), so one machine can neither fill the table nor hold the codes.
  app.post('/api/kiosk/start', async (c) => {
    const a = ((await c.req.json().catch(() => null)) ?? {}) as { id?: unknown };
    const id = typeof a.id === 'string' && KIOSK_SECRET.test(a.id) ? a.id : null;
    const address = `kiosk:${deps.clientAddress(c)}`;
    const locked = await accounts.throttle.lockedUntil([address]);
    if (locked) return tooMany(locked);
    const r = await accounts.kiosks.start(id);
    if (r === 'no-free-code') return c.json({ error: r }, 503);
    if (r.issued) await accounts.throttle.fail(address, THROTTLE.screen);
    return c.json(r.start);
  });

  /**
   * An Admin's try at a kiosk's code: as making an Admin, only from a fresh sign-in, since the kiosk's token outlives
   * every session (AUTH-R20); a wrong code counts against the address, the user and the organisation, as a screen's
   * code does (LIVE-R28). `attempt` says what came of the code; a refusal is the answer to send.
   */
  const tryCode = async (c: Context, caller: Caller, attempt: () => Promise<'invalid' | 'limit' | Response>): Promise<Response> => {
    if (!(await mayMakeAdmin(c, caller))) return fail(c, 403, 'reauth-required');
    const keys = [`address:${deps.clientAddress(c)}`, `kiosk-code-user:${caller.ctx.userId}`, `kiosk-code-org:${caller.orgId}`];
    const locked = await accounts.throttle.lockedUntil(keys);
    if (locked) return tooMany(locked);
    const r = await attempt();
    if (r === 'limit') return fail(c, 409, 'limit');
    if (r !== 'invalid') return r;
    await accounts.throttle.fail(keys, THROTTLE.address);
    return fail(c, 400, 'pair-code-invalid');
  };

  // Lägg till enhet asks whether six digits are a kiosk's before it asks for the name (spec 04 LIVE-R70); nothing is claimed.
  app.post(
    '/api/kiosks/check',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const a = await body(c, checkKioskRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      return tryCode(c, caller, async () => {
        const r = await accounts.kiosks.check(a.code, caller.orgId);
        return r === 'ok' ? c.json({ ok: true }) : r;
      });
    }),
  );

  // An Admin adds the kiosk showing the code, under its name: a stolen session cannot leave a kiosk behind that
  // survives Logga ut överallt (`tryCode`).
  app.post(
    '/api/kiosks/claim',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const a = await body(c, claimKioskRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      return tryCode(c, caller, async () => {
        const r = await accounts.kiosks.claim('code' in a ? { code: a.code } : { qr: a.qr }, caller.orgId, caller.ctx.userId, a.name);
        return typeof r === 'string' ? r : c.json({ kiosk: r });
      });
    }),
  );

  app.get(
    '/api/kiosks',
    withCaller('ManageRemoteDisplays', async (c, caller) => c.json(await accounts.kiosks.list(caller.orgId))),
  );

  // A kiosk's name for any member, for the page its QR code opens (spec 04 §12): 403 for a kiosk of another
  // organisation, which that page reads as not a member; 404 for one removed (Koppla från) or never there. That tells
  // any member whether an id is a kiosk's somewhere: an id is a random UUID, learnt only from the kiosk's QR code,
  // which shows it to the room anyway; taken for the clearer text on a removed kiosk's link.
  app.get(
    '/api/kiosks/:id',
    withCaller('Present', async (c, caller) => {
      const id = c.req.param('id')!;
      const k = (await accounts.kiosks.list(caller.orgId)).find((x) => x.id === id);
      if (k) return c.json({ id: k.id, name: k.name });
      return (await accounts.kiosks.existsAnywhere(id)) ? fail(c, 403, 'forbidden') : fail(c, 404, 'not-found');
    }),
  );

  app.patch(
    '/api/kiosks/:id',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const a = await body(c, renameKioskRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      const r = await accounts.kiosks.rename(caller.orgId, c.req.param('id')!, a.name);
      return r === 'ok' ? c.json({ ok: true }) : fail(c, 404, 'not-found');
    }),
  );

  // Lokal (spec 04 LIVE-R64): the room whose planned presentations a guest may present.
  app.put(
    '/api/kiosks/:id/room',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const a = await body(c, kioskRoomRequest);
      if (!a) return fail(c, 400, 'invalid-request');
      const r = await accounts.kiosks.setRoom(caller.orgId, c.req.param('id')!, a.roomId);
      return r === 'ok' ? c.json({ ok: true }) : fail(c, 404, 'not-found');
    }),
  );

  // Koppla från (AUTH-R21): its open sockets are checked at once, and closed.
  app.delete(
    '/api/kiosks/:id',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const id = c.req.param('id')!;
      if ((await accounts.kiosks.remove(caller.orgId, id)) !== 'ok') return fail(c, 404, 'not-found');
      liveSessionsChanged(c, caller.orgId, id);
      return c.json({ ok: true });
    }),
  );

  // Starta om (AUTH-R22, LIVE-R59): sent over the kiosk's live socket; 409 when no socket of it got it, or the
  // organisation's object could not be asked.
  app.post(
    '/api/kiosks/:id/restart',
    withCaller('ManageRemoteDisplays', async (c, caller) => {
      const id = c.req.param('id')!;
      if (!(await accounts.kiosks.exists(caller.orgId, id))) return fail(c, 404, 'not-found');
      const heard = await deps.liveSessionsChanged?.(caller.orgId, id, true).catch(() => false);
      return heard ? c.json({ ok: true }) : fail(c, 409, 'kiosk-offline');
    }),
  );

  // The kiosk's own: who it is. Only a kiosk's token; a person's session gets 403.
  app.get('/api/kiosk/me', async (c) => {
    const caller = await authenticate(c.req.raw, accounts, { kiosk: true });
    if (caller instanceof Response) return caller;
    if (!caller.kiosk) return fail(c, 403, 'forbidden');
    return c.json(await accounts.kiosks.me(caller.kiosk));
  });
}
