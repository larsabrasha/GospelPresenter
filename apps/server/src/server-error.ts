import type { Hono } from 'hono';

// An error nothing caught, written to the server's log beside its own events (the review, 2026-11-09): without it,
// one showed only as the platform's own failure. Where it happened and what, never a request's body or a token.

/** The paths whose next segment is a secret (a feed's file, a play token, a screen's id, an output's code), kept elsewhere only as a hash. */
const SECRET_AFTER = ['/cal/', '/api/calendar/', '/api/play/', '/api/screen/', '/api/live/screens/token/', '/api/watch/', '/api/display/'];

/** `path` with the secret it holds as `*` (the security review, 2026-12-05): a log is read by more than the database. */
export function maskedPath(path: string): string {
  const prefix = SECRET_AFTER.find((p) => path.startsWith(p));
  return prefix ? prefix + path.slice(prefix.length).replace(/^[^/]*/, '*') : path;
}

/** Logs every error `app`'s routes throw as `server-error`, and answers 500 `internal`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any app, whatever its bindings
export function logServerErrors(app: Hono<any>, log: (event: Record<string, unknown>) => void) {
  app.onError((err, c) => {
    log({ event: 'server-error', method: c.req.method, path: maskedPath(c.req.path), error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) });
    return c.json({ error: 'internal' }, 500);
  });
}
