import { deviceToken, storedSession } from './session.ts';
import { serverUrl } from '../server.ts';
import { DEMO } from '../demo/demo.ts';

/** An answer from the server's auth API. A network failure throws instead. */
export interface ApiResult<T> {
  status: number;
  body: T;
  /** The `error` code of a refusal. */
  error: string | null;
}

/** The session token (or `token`) and the paired-device token, as headers. */
export function authHeaders(token = storedSession()?.token): Record<string, string> {
  const device = deviceToken();
  return { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(device ? { 'x-gp-device': device } : {}) };
}

/**
 * How long a call may take, asked and answered, before it is given up and throws as a network failure: on a church's
 * weak Wi-Fi a call could hang for minutes, and the start (Boot.tsx) or a button with it (Lars, 2026-12-10).
 */
const TIMEOUT_MS = 30_000;

/**
 * Calls the server (server.ts: the one the page came from, or the phone app's), with the session token (or `token`) and
 * the paired-device token. `timeoutMs` in place of the 30 s; null for none, for a call that sends much or works long.
 */
export async function api<T = unknown>(method: string, path: string, body?: unknown, opts: { token?: string; timeoutMs?: number | null } = {}): Promise<ApiResult<T>> {
  // The demo has no server (docs/demo.md): every call fails as it does offline, and asks nothing of the network.
  if (DEMO) throw new TypeError('the demo has no server');
  const res = await fetch(serverUrl(path), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...authHeaders(opts.token ?? storedSession()?.token),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    // Also over the body's reading below: an answer cut off there is `unreadable`.
    signal: opts.timeoutMs === null ? undefined : AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
  });
  // A body that did not arrive whole (a reload or the network cutting it short) is no answer, even under a 2xx: as a
  // success with no body it once stored an empty identity and signed the device out at its next start. An empty body
  // (204) is an answer.
  const text = await res.text().catch(() => null);
  let parsed = null as T;
  let unreadable = text === null;
  if (text) {
    try {
      parsed = JSON.parse(text) as T;
    } catch {
      unreadable = true;
    }
  }
  const error = res.ok ? (unreadable ? 'unreadable' : null) : ((parsed as { error?: string } | null)?.error ?? `http-${res.status}`);
  return { status: res.status, body: parsed, error };
}
