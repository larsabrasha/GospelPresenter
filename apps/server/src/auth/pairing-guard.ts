// Pairing on a desktop host: which device a request comes from, and the
// guard that refuses every API request from a device that is not paired.
import type { Context, MiddlewareHandler } from 'hono';
import type { AuthError } from '@gp/core';
import { constantTimeEqual } from '../crypto.ts';
import type { Accounts } from '../global/index.ts';
import { credentials } from './caller.ts';

/** Pairing on a desktop host: only the host's own window and paired devices may use the API. */
export interface Pairing {
  /** Held by the host's main process, which adds it to its own window's requests; never stored. */
  hostToken: string;
  /** For development only (`GP_DEV_PAIR=1`): `/api/pair/dev` pairs any device that asks, as the first admin. */
  dev?: boolean;
}

export async function deviceOf(req: Request, accounts: Accounts, pairing: Pairing): Promise<'host' | 'paired' | null> {
  const { device } = credentials(req);
  if (!device) return null;
  if (constantTimeEqual(device, pairing.hostToken)) return 'host';
  return (await accounts.pairing.pairedDevice(device)) ? 'paired' : null;
}

/**
 * The anonymous outputs (spec 04 §5, §6): public outputs, saved screens and temporary screens. And a video's
 * stream (`/api/play/{token}/…`), whose token, minted for a paired device's session, is its credential:
 * a `<video src>` cannot send the device's header. And a calendar feed (`/api/calendar/{secret}.ics`, a church's
 * public one `/cal/{name}-{secret}.ics`), whose secret is its credential: a calendar app is no device that pairs.
 */
const ANONYMOUS_PREFIXES = ['/api/watch/', '/api/display/', '/api/screen/', '/api/play/', '/api/calendar/', '/cal/'];
/**
 * Paths an unpaired device may reach: the pairing itself, and which new features an output's page shows, as the page is
 * for anyone on the LAN. Everything outside the API is the static app.
 */
const OPEN_PATHS = new Set(['/api/pair/status', '/api/pair/claim', '/api/pair/dev', '/api/new-features']);
/**
 * An assistant's MCP requests (docs/mcp.md): the bearer key is their credential, checked by the route; no device sends
 * them. And its OAuth, which the 401 of `/api/mcp` names (auth/oauth-routes.ts): registering, and trading a code or a
 * refresh token, each its own credential; the person allows it on a paired device or the host's window.
 */
const KEYED_PATHS = new Set(['/api/mcp', '/api/oauth/register', '/api/oauth/token']);
/**
 * The host's own sign-in, which runs in the system browser of the host's
 * machine (spec 01 device sign-in): Google, or a passkey ceremony. That
 * browser is not paired, so these answer it, but only from this machine: a
 * device on the LAN never signs in against the host, it pairs.
 */
const LOOPBACK_PATHS = new Set([
  '/api/app-login',
  '/api/auth/google/start',
  '/api/auth/google/callback',
  '/api/auth/app-callback.js',
  '/api/auth/passkey/start',
  '/api/auth/passkey/finish',
  '/api/auth/passkey.js',
]);
/** Everything the server answers itself is under `/api/`, or `/cal/` for a church's public calendar; every other path is the web app. */
export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/') || path.startsWith('/cal/');
}

/** Whether a socket address is this machine. */
function isLoopback(address: string): boolean {
  return address === '::1' || /^(::ffff:)?127\./.test(address);
}

/** Refuses every API request from a device that is not paired, before anything else runs. */
export function pairingGuard(accounts: Accounts, pairing: Pairing, clientAddress: (c: Context) => string): MiddlewareHandler {
  return async (c, next) => {
    // Public outputs and screens are for anyone on the LAN, paired or not (spec 04 §5, §6): a TV is no device that signs in.
    if (!isApiPath(c.req.path) || OPEN_PATHS.has(c.req.path) || KEYED_PATHS.has(c.req.path) || ANONYMOUS_PREFIXES.some((p) => c.req.path.startsWith(p)) || c.req.path === '/api/screen') return next();
    if (LOOPBACK_PATHS.has(c.req.path) && isLoopback(clientAddress(c))) return next();
    if (!(await deviceOf(c.req.raw, accounts, pairing))) return c.json({ error: 'device-not-paired' satisfies AuthError }, 403);
    return next();
  };
}
