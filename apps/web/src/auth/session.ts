import type { Me, Role, SignInResponse } from '@gp/core';
import type { Session } from '../db/protocol.ts';
import { isHostWindow } from '../hostWindow.ts';
import { DEMO, demoSession } from '../demo/demo.ts';

// Who is signed in on this device. The session token and the identity the
// server last gave are kept in localStorage, so a signed-in device opens
// straight into its own database, also with no network (spec 06 "Device
// identity": no client-side expiry). The server decides on every request.

const SESSION_KEY = 'gp.session';
/**
 * Where a sign-in goes back to once it is done (Boot.tsx): an assistant's OAuth question (pages/OAuthAllow.tsx), a
 * kiosk's page (spec 04 §12) or adding a kiosk (spec 01 AUTH-R20), opened signed out.
 */
export const SIGN_IN_RETURN = 'gp.signInReturn';
/** The token a desktop host gave this device when it was paired; kept across sign-outs. */
const DEVICE_KEY = 'gp.device';

export interface StoredSession {
  token: string;
  me: Me;
}

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null; // corrupt or unreadable: treated as signed out (DESK-R6)
  }
}

function write(key: string, value: unknown) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

export function storedSession(): StoredSession | null {
  const s = read<StoredSession>(SESSION_KEY);
  return s && typeof s.token === 'string' && s.me?.userId && s.me.orgId ? s : null;
}

export function saveSession(r: SignInResponse) {
  write(SESSION_KEY, r);
}

/** Where the reports of errors not sent yet are kept (errorQueue.ts): they go with the session they were made in. */
export const ERROR_QUEUE_KEY = 'gp.errorQueue';

/**
 * Forgets the session on this device. The local database stays (D3): signing in again as the same user resumes it.
 * `keepReports` when the server ended the session and the user is on the way in again: the reports of errors wait for
 * them, and are let go when it is another who signs in (errorQueue.ts).
 */
export function forgetSession({ keepReports = false } = {}) {
  write(SESSION_KEY, null);
  if (!keepReports) write(ERROR_QUEUE_KEY, null);
}

/**
 * Keeps who the server says is signed in, when that is the session this device has now: an answer that comes after a
 * sign-out, or another tab's sign-in, is somebody else's. The new features stay as they were: `keepNewFeatures`.
 */
export function updateMe(me: Me | null) {
  const s = storedSession();
  // Never a `me` that reads back as signed out: an answer whose body did not arrive (a reload cutting
  // `/api/auth/me` short, which `api` gives as a success with no body) once signed the device out at its next start.
  if (s && me?.userId && me.orgId && me.sessionId === s.me.sessionId) write(SESSION_KEY, { ...s, me: { ...me, newFeatures: s.me.newFeatures } });
}

/** Keeps the new features that are on in the session `sessionId` (newFeatures.ts), when it is still the one this device has. */
export function keepNewFeatures(sessionId: string, newFeatures: string[]) {
  const s = storedSession();
  if (s?.me.sessionId === sessionId) write(SESSION_KEY, { ...s, me: { ...s.me, newFeatures } });
}

export function deviceToken(): string | null {
  return read<string>(DEVICE_KEY);
}

export function saveDeviceToken(token: string | null) {
  write(DEVICE_KEY, token);
}

/** `?storage=memory` keeps the database in memory even where OPFS exists (development and tests). */
function memoryOnly(): boolean {
  return new URLSearchParams(location.search).get('storage') === 'memory';
}

/** What the database worker needs to open this user's database and sync it. */
export function workerSession(s: StoredSession): Session {
  if (DEMO) return { ...demoSession(), ...(memoryOnly() ? { storage: 'memory' as const } : {}) };
  return {
    userId: s.me.userId,
    orgId: s.me.orgId,
    role: s.me.role as Role,
    token: s.token,
    device: deviceToken(),
    ...(memoryOnly() ? { storage: 'memory' as const } : {}),
    ...(isHostWindow() ? { hostWindow: true as const } : {}),
  };
}

/** A name for this device in the server's lists. */
export function deviceName(): string {
  return window.gpDesktop?.deviceName ?? navigator.userAgent.match(/iPad|iPhone|Android|Macintosh|Windows|Linux/)?.[0] ?? 'Webbläsare';
}
