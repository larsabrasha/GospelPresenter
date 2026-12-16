// A guest's token at a kiosk (spec 01 AUTH-R23; docs/kiosk.md "Without an account"), kept apart from a sign-in: it
// never replaces a member's session, and a reload or a locked phone comes back to the kiosk it controls, until the
// kiosk goes free or another guest comes in.

const GUEST_KEY = 'gp.guest';

interface StoredGuest {
  kioskId: string;
  token: string;
}

/** The guest's token kept for `kioskId`, or null. */
export function guestToken(kioskId: string): string | null {
  try {
    const g = JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null') as StoredGuest | null;
    return g?.kioskId === kioskId && typeof g.token === 'string' ? g.token : null;
  } catch {
    return null; // corrupt: no token
  }
}

/** Keeps the token: one kiosk's at a time, the last one in. */
export function saveGuestToken(kioskId: string, token: string) {
  localStorage.setItem(GUEST_KEY, JSON.stringify({ kioskId, token } satisfies StoredGuest));
}

export function forgetGuestToken() {
  localStorage.removeItem(GUEST_KEY);
}

const HERE_KEY = 'gp.guestHere';

/**
 * A member of another organisation at a kiosk that takes guests comes in as a guest (Lars, 2026-12-16): the kiosk's
 * id, kept for this tab, opens its link as a guest's though the phone is signed in.
 */
export function guestHere(kioskId: string): boolean {
  return sessionStorage.getItem(HERE_KEY) === kioskId;
}

export function beGuestHere(kioskId: string) {
  sessionStorage.setItem(HERE_KEY, kioskId);
}
