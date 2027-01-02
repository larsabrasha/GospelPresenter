// What every group of auth routes shares: the dependencies, request parsing,
// the error answer, the cookies, and the helpers that close over the
// dependencies (throttling, sessions, callers, and starting a sign-in).
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { ACCOUNT_LIMITS, can, safeError, type AuthError, type NewFeatureName, type PasskeyOptions, type Permission, type SignInResponse } from '@gp/core';
import { newSecret } from '../crypto.ts';
import { LOGIN_FLOW, PASSKEY_FLOW, type Accounts, tooManyAttempts } from '../global/index.ts';
import type { GoogleOidc } from '../google.ts';
import type { MailConfig } from '../mail.ts';
import { inOrg } from '../server-error.ts';
import type { Log } from '../server-log.ts';
import type { Passkeys } from '../webauthn.ts';
import { authenticate, type Caller } from './caller.ts';
import { signInFailed } from './pages.ts';
import { deviceOf, type Pairing } from './pairing-guard.ts';

export interface AuthDeps {
  accounts: Accounts;
  /** What `/api/auth/setup` must be given (D19). Null: setup is closed until one is configured. */
  setupToken: string | null;
  /** The caller's network address as counted (`addressPrefix`: an IPv6 address's /64), for throttles and open flows. */
  clientAddress: (c: Context) => string;
  /** Sign-in with Google; null when no client is configured. */
  google: GoogleOidc | null;
  /** Passkeys; null when no RP ID is configured. With neither, no one can sign in or set up. */
  passkeys: Passkeys | null;
  /** How young a session must be to add a login to its user (ACCOUNT_LIMITS.freshSignInMs by default). */
  freshSignInMs?: number;
  /** E-mail; null or absent when the server has no Resend key, sender or app address. */
  mail?: MailConfig | null;
  /** The new features that are on (docs/new-features.md); absent: none. */
  newFeatures?: ReadonlySet<NewFeatureName>;
  /** Deletes an organisation's data and files once its accounts are gone (`DELETE /api/orgs/{id}`). */
  dropOrgData?: (orgId: string) => Promise<void>;
  /**
   * Checks a user's live sockets in an organisation at once, after they were signed out, removed or given another
   * role, or a kiosk's after it was disconnected (live-session.ts). `restart`: a kiosk's Starta om (LIVE-R59) instead,
   * true when one of its sockets heard it.
   */
  liveSessionsChanged?: (orgId: string, userId: string, restart?: boolean) => Promise<boolean | void>;
  /** Set on a desktop host. */
  pairing?: Pairing;
  debug?: boolean;
  /** Why a sign-in was refused, for the server's log only (spec 01: the user sees one generic error). */
  log?: Log;
}

/** A Zod schema, as far as this file needs one (the server does not depend on Zod itself). */
export interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

export async function body<T>(c: Context, schema: Schema<T>): Promise<T | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

export const fail = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 429 | 503, error: AuthError, extra: object = {}) =>
  c.json({ error, ...extra }, status);

/** The cookie that binds a sign-in to the browser that started it. */
export const FLOW_COOKIE = 'gp_flow';
/** The cookie a web sign-in hands its session over with, once. */
export const HANDOFF_COOKIE = 'gp_handoff';
/** The cookie that binds a passkey ceremony to the browser that started it. */
export const PASSKEY_COOKIE = 'gp_pk';

/** The helpers the route groups share, closed over `deps`. */
export function authKit(deps: AuthDeps) {
  const { accounts, google, passkeys } = deps;
  const freshMs = deps.freshSignInMs ?? ACCOUNT_LIMITS.freshSignInMs;
  const log = deps.log ?? (() => undefined);

  const tooMany = (until: number) => tooManyAttempts(until, accounts.now());

  async function signedIn(userId: string, orgId: string, deviceName: string, pairedDeviceId: string | null = null): Promise<SignInResponse | null> {
    const role = await accounts.members.roleIn(userId, orgId);
    if (!role) return null;
    const { token, sessionId } = await accounts.members.createSession(userId, orgId, deviceName, pairedDeviceId);
    const me = await accounts.members.me({ sessionId, userId, orgId, role });
    return me && { token, me };
  }

  /** Runs `fn` for an authenticated caller who has `permission`. */
  const withCaller =
    (permission: Permission | null, fn: (c: Context, caller: Caller) => Promise<Response>) =>
    async (c: Context): Promise<Response> => {
      const caller = await authenticate(c.req.raw, accounts);
      if (caller instanceof Response) return caller;
      inOrg(c, caller.orgId);
      if (permission && !can(caller.ctx.role, permission)) return fail(c, 403, 'forbidden');
      return fn(c, caller);
    };

  const secure = (c: Context) => new URL(c.req.url).protocol === 'https:';
  const cookie = (c: Context, name: string, value: string, maxAge: number) =>
    setCookie(c, name, value, { path: '/api/auth', httpOnly: true, sameSite: 'Lax', secure: secure(c), maxAge });

  /**
   * A caller who may add a login to themselves: signed in by themselves (not
   * by a pairing someone else made), and recently (ACCOUNT_LIMITS.freshSignInMs).
   */
  async function mayAddLogin(c: Context): Promise<Caller | Response> {
    const caller = await authenticate(c.req.raw, accounts);
    if (caller instanceof Response) return caller;
    if (caller.paired) return fail(c, 403, 'forbidden');
    if (accounts.now() - caller.signedInAt > freshMs) return fail(c, 403, 'reauth-required');
    return caller;
  }

  /**
   * Binds a passkey flow to this browser, gives it a challenge, and answers the options for it, with the organisation
   * an app's flow would join (`joining`, for the question its page asks first; null for any other flow).
   */
  async function startPasskey(c: Context, state: string): Promise<{ options: PasskeyOptions; joining: string | null } | AuthError> {
    if (!passkeys) return 'passkey-disabled';
    const browser = newSecret('');
    const challenge = newSecret('');
    const flow = await accounts.passkeys.startFlow(state, browser, challenge);
    if (!flow) return 'passkey-failed';
    let options: PasskeyOptions;
    if (flow.kind === 'authenticate') options = { get: passkeys.requestOptions(challenge) };
    else {
      const who = await accounts.passkeys.registrant(flow);
      if (typeof who === 'string') return who;
      options = { create: passkeys.creationOptions({ challenge, userId: who.userId, name: who.email ?? who.name, displayName: who.name, exclude: who.exclude }) };
    }
    cookie(c, PASSKEY_COOKIE, browser, PASSKEY_FLOW.ttlMs / 1000);
    const joining = flow.callbackScheme && flow.inviteHash ? await accounts.invitations.joining(flow.inviteHash) : null;
    return { options, joining };
  }

  /**
   * Sends `state` to Google. A web sign-in's flow was bound to its browser when the page began it, and goes on
   * only there: a start link sent to someone else signs nobody in, nor makes their account join an invitation's
   * organisation. An app's begins in the system browser, so the browser that opens it first is bound now; with
   * `bound`, only a flow already bound to this browser goes on (one whose person was asked to join, `joinPage`).
   */
  async function start(c: Context, state: string, forApp: boolean, bound = false): Promise<Response> {
    if (!google) return signInFailed(c, 'google-disabled', forApp);
    const flow = (await bindFlow(c, state, bound))?.flow;
    if (!flow) return signInFailed(c, 'google-failed', forApp);
    c.header('referrer-policy', 'no-referrer');
    return c.redirect(await google.authorizeUrl({ state, nonce: flow.nonce, verifier: flow.verifier, redirectUri: google.redirectUri(c.req.url) }), 302);
  }

  /**
   * Binds the flow `state` to this browser, its cookie made when it has none (with `bound`, only a flow bound to it
   * already); null when the flow may not go on here.
   */
  async function bindFlow(c: Context, state: string, bound = false) {
    const browser = getCookie(c, FLOW_COOKIE) ?? newSecret('');
    const flow = await accounts.signIn.claimFlow(state, browser, bound);
    if (!flow) return null;
    cookie(c, FLOW_COOKIE, browser, LOGIN_FLOW.ttlMs / 1000);
    return { flow, browser };
  }

  /**
   * Whether the caller signed in by themselves (not by a pairing someone else made), and recently: what turning on
   * superadminläge and making someone Admin ask for.
   */
  const fresh = (caller: Pick<Caller, 'paired' | 'signedInAt'>) => !caller.paired && accounts.now() - caller.signedInAt <= freshMs;

  /**
   * Whether the caller may make someone Admin: a fresh sign-in (`fresh`), or, on a desktop host, its own window, which
   * stands in the church and signs in only through the system browser; a paired device never may.
   */
  const mayMakeAdmin = async (c: Context, caller: Caller) =>
    fresh(caller) || (!!deps.pairing && !caller.paired && (await deviceOf(c.req.raw, accounts, deps.pairing)) === 'host');

  /** The target user, only if they are in the caller's organisation (PERM-R3). */
  const target = (caller: Caller, id: string) => accounts.members.member(id, caller.orgId);
  const actor = (caller: Caller) => ({ id: caller.ctx.userId, role: caller.ctx.role });

  /**
   * Work that goes on after the answer: on Workers kept alive with `waitUntil`, on Node simply not awaited. A
   * failure is logged. "Glömt hur du loggar in?" answers before it knows whether a mail goes, so the time it takes
   * does not tell whether the address has an account.
   */
  const inBackground = (c: Context, work: () => Promise<void>) => {
    const p = work().catch((e: unknown) => log({ event: 'background-failed', ...safeError(e) }));
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      // Node: no execution context; the promise runs on by itself.
    }
  };

  /** `userId`'s live sockets in `orgId`, checked again after the answer: they were signed out, removed or given another role. */
  const liveSessionsChanged = (c: Context, orgId: string, userId: string) => {
    const changed = deps.liveSessionsChanged;
    if (changed) inBackground(c, async () => void (await changed(orgId, userId)));
  };

  /** `userId`'s live sockets in every organisation, checked again after the answer: a reset link ended all their sessions. */
  const resetEndedSessions = (c: Context, userId: string) => {
    const changed = deps.liveSessionsChanged;
    if (changed) inBackground(c, async () => {
      for (const o of await accounts.members.orgsOf(userId)) await changed(o.id, userId);
    });
  };

  return { deps, accounts, google, passkeys, log, tooMany, inBackground, liveSessionsChanged, resetEndedSessions, signedIn, withCaller, secure, cookie, mayAddLogin, startPasskey, start, bindFlow, target, actor, fresh, mayMakeAdmin };
}

export type AuthKit = ReturnType<typeof authKit>;
