// Passkey ceremonies: begin (from a page or an app), the system browser's
// page and script, and the credential coming back.
import type { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { ACCOUNT_LIMITS, isCallbackScheme, passkeyBeginRequest, passkeyFinishRequest, type AuthError, type PasskeyBeginResponse, type PasskeyFinishResponse } from '@gp/core';
import { newRowId } from '../crypto.ts';
import { PASSKEY_FLOW, type NewLogin } from '../global/index.ts';
import { parseClientData } from '../webauthn.ts';
import type { Caller } from './caller.ts';
import { body, fail, PASSKEY_COOKIE, type AuthKit } from './kit.ts';
import { callbackLink, passkeyPage, PASSKEY_JS, signInFailed } from './pages.ts';
import { deviceOf } from './pairing-guard.ts';

export function passkeyRoutes(app: Hono, kit: AuthKit) {
  const { deps, accounts, passkeys, log, signedIn, secure, mayAddLogin, startPasskey, resetEndedSessions } = kit;

  // -------------------------------------------------------------- passkeys

  /**
   * Starts a passkey ceremony (see `passkeyBeginRequest`). A web page gets
   * its options at once, bound to this browser by a cookie; an app gets a
   * URL for the system browser, which binds the flow when it opens it. On a
   * desktop host, only the host's own window may begin, and only through the
   * system browser, as for Google.
   */
  app.post('/api/auth/passkey/begin', async (c) => {
    const a = await body(c, passkeyBeginRequest);
    if (!a) return fail(c, 400, 'invalid-request');
    if (a.app && !isCallbackScheme(a.app.callbackScheme)) return fail(c, 400, 'callback-scheme');
    if (!passkeys) return fail(c, 503, 'passkey-disabled');
    if (deps.pairing && (!a.app || (await deviceOf(c.req.raw, accounts, deps.pairing)) !== 'host')) return fail(c, 403, 'forbidden');
    // A sign-in may accept an invitation (an account one has gains the membership); a reset link wants a new passkey.
    const kind = a.invite ? (await accounts.invitations.lookup(a.invite)) ?? (await accounts.members.invite(a.invite)) : null;
    if (kind && kind.state !== 'valid') return fail(c, 400, kind.state === 'expired' ? 'invite-expired' : 'invite-invalid');
    const join = kind?.state === 'valid' && kind.kind === 'join';
    if (a.mode === 'signin' && a.invite && !join) return fail(c, 400, 'invalid-request');
    // A new account is named by the person making it.
    if (a.mode === 'register' && join && !a.personName) return fail(c, 400, 'invalid-request');
    // A passkey for yourself, from your own fresh session: never for someone else (there is no user id to give).
    let owner: Caller | null = null;
    if (a.mode === 'register' && !a.invite) {
      const caller = await mayAddLogin(c);
      if (caller instanceof Response) return caller;
      if ((await accounts.logins.list(caller.ctx.userId)).length >= ACCOUNT_LIMITS.loginsPerUser) return fail(c, 409, 'limit');
      owner = caller;
    }
    const state = await accounts.passkeys.createFlow({
      kind: a.mode === 'signin' ? 'authenticate' : 'register',
      address: deps.clientAddress(c),
      userId: owner?.ctx.userId ?? (join && a.mode === 'register' ? newRowId() : undefined),
      sessionId: owner?.sessionId,
      inviteToken: a.invite,
      name: a.name,
      personName: join && a.mode === 'register' ? a.personName : undefined,
      deviceName: a.app?.deviceName ?? '',
      callbackScheme: a.app?.callbackScheme ?? null,
    });
    if (state === 'limit') return fail(c, 429, 'too-many-attempts', { retryAfter: PASSKEY_FLOW.ttlMs / 1000 });
    if (a.app) return c.json({ url: `/api/auth/passkey/start?flow=${encodeURIComponent(state)}` } satisfies PasskeyBeginResponse);
    const started = await startPasskey(c, state);
    if (typeof started === 'string') return fail(c, 400, started);
    return c.json({ options: started.options } satisfies PasskeyBeginResponse);
  });

  /**
   * The system browser opens an app's ceremony here: the flow is bound to it, and the page runs the ceremony. One that
   * accepts an invitation asks "Gå med i {org}?" first, since the link may have been sent to someone else.
   */
  app.get('/api/auth/passkey/start', async (c) => {
    const started = await startPasskey(c, c.req.query('flow') ?? '');
    if (typeof started !== 'string') return passkeyPage(c, started.options, started.joining);
    log({ event: 'passkey-refused', reason: `start: ${started}` });
    return signInFailed(c, started, true);
  });

  app.get('/api/auth/passkey.js', (c) => {
    c.header('content-type', 'text/javascript; charset=utf-8');
    c.header('cache-control', 'no-store');
    return c.body(PASSKEY_JS);
  });

  /**
   * The credential comes back. Its flow must be the one its challenge names,
   * started in this browser, of the same kind (a registration's challenge
   * never signs anyone in), unused and not expired; taking it uses it, so a
   * credential cannot be replayed. Then the credential is verified, and the
   * passkey is linked (invite, or a signed-in user adding one) or signs in.
   */
  app.post('/api/auth/passkey/finish', async (c) => {
    const a = await body(c, passkeyFinishRequest);
    if (!a) return fail(c, 400, 'invalid-request');
    if (!passkeys) return fail(c, 503, 'passkey-disabled');
    const browser = getCookie(c, PASSKEY_COOKIE) ?? '';
    deleteCookie(c, PASSKEY_COOKIE, { path: '/api/auth', secure: secure(c) });
    const cred = a.credential;
    const kind = cred.response.attestationObject !== undefined ? 'register' : 'authenticate';
    const cd = parseClientData(cred.response.clientDataJSON);
    const flow = browser && cd ? await accounts.passkeys.takeFlow(cd.challenge, browser, kind) : null;
    const refused = (error: AuthError, reason: string) => {
      log({ event: 'passkey-refused', reason });
      const status = error === 'unauthenticated' ? 401 : error === 'not-a-member' ? 403 : error === 'login-taken' || error === 'limit' ? 409 : 400;
      return fail(c, status, error);
    };
    if (!flow || !cd) return refused('passkey-failed', !browser ? 'no-flow-cookie' : !cd ? 'client-data' : 'unknown-challenge');

    let who: { userId: string; orgId: string };
    if (kind === 'register') {
      const p = await passkeys.verifyRegistration(cred, cd);
      if ('problem' in p) return refused('passkey-failed', p.problem);
      const login: NewLogin = { provider: 'passkey', passkey: p, name: flow.name ?? ((flow.callbackScheme ? flow.deviceName : a.deviceName) || 'Passkey') };
      if (!flow.inviteHash) {
        const added = await accounts.logins.add(flow.userId ?? '', flow.sessionId ?? '', login);
        if (typeof added === 'string') return refused(added, added);
        return c.json((flow.callbackScheme ? { done: true } : { added }) satisfies PasskeyFinishResponse);
      }
      const r = flow.personName
        ? await accounts.invitations.createAccount(flow.inviteHash, { userId: flow.userId ?? undefined, name: flow.personName, login, googleEmail: null })
        : await accounts.signIn.acceptInvite(flow.inviteHash, login);
      if (typeof r === 'string') return refused(r, r);
      if (!flow.personName) resetEndedSessions(c, r.userId);
      who = r;
    } else {
      const stored = await accounts.passkeys.get(cred.id);
      if (!stored) return refused('passkey-failed', 'unknown-credential');
      const v = await passkeys.verifyAssertion(cred, cd, stored);
      if ('problem' in v) return refused('passkey-failed', v.problem);
      if (!(await accounts.passkeys.use(cred.id, stored.signCount, v.signCount))) return refused('passkey-failed', 'counter-race');
      const r = flow.inviteHash ? await accounts.invitations.accept(flow.inviteHash, stored.userId) : await accounts.signIn.signedInAs(stored.userId);
      if (typeof r === 'string') return refused(r, r);
      who = r;
    }
    if (flow.callbackScheme) {
      // Checked again where the token is minted (AUTH-R10).
      if (!isCallbackScheme(flow.callbackScheme)) return refused('callback-scheme', 'callback-scheme');
      const r = await signedIn(who.userId, who.orgId, flow.deviceName);
      return r ? c.json({ callback: callbackLink(flow.callbackScheme, r) } satisfies PasskeyFinishResponse) : refused('not-a-member', 'not-a-member');
    }
    const r = await signedIn(who.userId, who.orgId, a.deviceName);
    return r ? c.json(r satisfies PasskeyFinishResponse) : refused('not-a-member', 'not-a-member');
  });
}
