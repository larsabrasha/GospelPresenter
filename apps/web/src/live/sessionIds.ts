import { newId } from '../ids.ts';

// The ids of the live sessions this window and this device present, kept in the browser (spec 04, LIVE-R50).

/** This window's session id: kept for the tab's life, so a reload resumes the same session (spec 04). */
export function windowSessionId(): string {
  const key = 'gp.liveSession';
  try {
    const known = sessionStorage.getItem(key);
    if (known) return known;
    const made = newId();
    sessionStorage.setItem(key, made);
    return made;
  } catch {
    return newId();
  }
}

/** Makes `id` this window's session id, for the reload that resumes it (LIVE-R50, ResumeOffer). */
export function adoptWindowSession(id: string) {
  try {
    sessionStorage.setItem('gp.liveSession', id);
  } catch {
    // no storage: the reload starts a session of its own
  }
}

/**
 * The session this device presented last, kept past the window (LIVE-R50): the one a restarted app may go on with. And
 * every session its windows presented, as each tab has its own: those Avsluta ends with it (`LiveLink.own`).
 */
export function rememberOwned(id: string) {
  try {
    if (localStorage.getItem(OWNED) !== id) localStorage.setItem(OWNED, id);
    // A key for each, as two tabs that add to one list at the same moment lose one of them.
    if (presentedHere(id)) return;
    const old = (key: string) => key.startsWith(DEVICE_SESSION) && Date.now() - Number(localStorage.getItem(key)) > DEVICE_SESSION_MS;
    for (const key of Object.keys(localStorage).filter(old)) localStorage.removeItem(key);
    localStorage.setItem(DEVICE_SESSION + id, String(Date.now()));
  } catch {
    // no storage: a restart offers nothing, and a closed tab's session stays until someone ends it
  }
}

/** Whether a window of this device presented the session. */
export function presentedHere(id: string): boolean {
  try {
    return localStorage.getItem(DEVICE_SESSION + id) !== null;
  } catch {
    return false;
  }
}

export function lastOwned(): string | null {
  try {
    return localStorage.getItem(OWNED);
  } catch {
    return null;
  }
}

export function forgetOwned() {
  try {
    localStorage.removeItem(OWNED);
  } catch {
    // no storage: nothing kept
  }
}

const OWNED = 'gp.ownedSession';
/** Before a session's id: when this device first presented it. */
const DEVICE_SESSION = 'gp.deviceSession:';
/** How long that is kept: far past the two hours the server keeps a session whose window is gone. A window still open adds its own again. */
const DEVICE_SESSION_MS = 7 * 24 * 60 * 60_000;
