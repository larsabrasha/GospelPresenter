import { safeError, safePath } from '@gp/core';
import type { Context, Hono } from 'hono';
import type { Log } from './server-log.ts';

// An error nothing caught, written to the server's log beside its own events (the review, 2026-11-09): without it,
// one showed only as the platform's own failure. Where it happened and what, in fixed words (safe-error.ts), never the
// error's own text, a request's body or a token.

/** The paths whose next segment is a secret (a feed's file, a play token, a screen's id, an output's code), kept elsewhere only as a hash. */
const SECRET_AFTER = ['/cal/', '/api/calendar/', '/api/play/', '/api/screen/', '/api/live/screens/token/', '/api/watch/', '/api/display/'];

/** The words of the server's own addresses (server-error.test.ts holds the routes to them); any other part is an id or a secret. */
const WORDS = new Set(
  `api cal .well-known oauth-authorization-server oauth-protected-resource admin assistants sessions users app-login auth app-callback.js calendar-feeds email
  confirm google begin callback finish start host-window invites lookup logins passkey mcp-keys me orgs passkey.js recover setup signout state superadmin switch
  bibles own-way calendar-import calendar-subscriptions refresh calendar client-errors debug counts dump membership session display guest import legacy invitations kiosk
  kiosks restart room check claim live screens save cancel token socket mcp media play upload my-reports messages unread oauth authorize client register org
  public-calendar pair code dev devices status people reports screen slides pptx sync poke pull push watch
  open digits events exists image images video canvas now internal drop live-recheck backup subscriptions mcp-blob
  new-features new-feature-choices new-feature-targets everyone`.split(/\s+/),
);

/** `path` with the secret it holds, and every id, as `*` (the security review, 2026-12-05): a log is read by more than the database. */
export function maskedPath(path: string): string {
  const prefix = SECRET_AFTER.find((p) => path.startsWith(p));
  return safePath(prefix ? prefix + path.slice(prefix.length).replace(/^[^/]*/, '*') : path, WORDS);
}

/** A request's error as the log has it; `orgId` where the organisation is known. */
export const serverError = (req: { method: string; path: string }, e: unknown, orgId?: string | null) => ({ event: 'server-error', ...(orgId === undefined ? {} : { orgId }), method: req.method, path: maskedPath(req.path), ...safeError(e) });

const ORG = 'logOrg';
/** Notes which organisation `c`'s request turned out to be for, as soon as it is known: an error in it is logged with it, and counted apart from another's. */
export const inOrg = (c: Context, orgId: string) => c.set(ORG, orgId);

/** Logs every error `app`'s routes throw as `server-error`, and answers 500 `internal`; `orgId`, when `app` is one organisation's, or else the one the request was for (`inOrg`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any app, whatever its bindings
export function logServerErrors(app: Hono<any>, log: Log, orgId?: string | null) {
  app.onError((err, c) => {
    log(serverError(c.req, err, orgId ?? (c.get(ORG) as string | undefined)));
    return c.json({ error: 'internal' }, 500);
  });
}
