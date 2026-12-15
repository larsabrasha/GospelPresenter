// The codes a free kiosk's QR code carries (spec 04, LIVE-R54, R55): the kiosk makes them, shows a new one every
// KIOSK_CODE_RENEW_MS while free, and opens a presentation only with one it first showed in the last KIOSK_CODE_GOOD_MS,
// so a photo of the screen does not open presentations from home next week. Kept in the kiosk's memory only: after a
// restart the old codes are gone, and the phone scans again.

/** A new code every 2 minutes while the kiosk shows one. */
export const KIOSK_CODE_RENEW_MS = 2 * 60_000;
/** A code counts for 10 minutes from when it was first shown. */
export const KIOSK_CODE_GOOD_MS = 10 * 60_000;

/** A code the kiosk showed, and when it first showed it. */
export interface ShownKioskCode {
  code: string;
  shownAt: number;
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** A new code from 16 random bytes (the caller's `crypto.getRandomValues`), base64url: 22 characters (KIOSK_LINK_CODE). */
export function kioskLinkCode(random: (n: number) => Uint8Array): string {
  const bytes = random(16);
  let code = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    // Three bytes make four characters; the last one or two bytes make two or three, unpadded.
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 4) / 3));
    for (let c = 0; c < chars; c++) code += BASE64URL[(n >> (18 - 6 * c)) & 63];
  }
  return code;
}

/**
 * The codes after `now`, newest first: a new one when none was shown or the newest is KIOSK_CODE_RENEW_MS old, and
 * none older than KIOSK_CODE_GOOD_MS. The same list when nothing changed, so a caller can tell.
 */
export function renewKioskCodes(shown: readonly ShownKioskCode[], now: number, fresh: () => string): readonly ShownKioskCode[] {
  const good = shown.filter((c) => now - c.shownAt < KIOSK_CODE_GOOD_MS);
  const newest = good[0];
  if (newest && now - newest.shownAt < KIOSK_CODE_RENEW_MS) return good.length === shown.length ? shown : good;
  return [{ code: fresh(), shownAt: now }, ...good];
}

/** Whether a free kiosk takes `code` at `now`: one it showed less than KIOSK_CODE_GOOD_MS ago. */
export function kioskCodeAccepted(shown: readonly ShownKioskCode[], code: string, now: number): boolean {
  return shown.some((c) => c.code === code && now - c.shownAt < KIOSK_CODE_GOOD_MS);
}

/**
 * Whether a phone takes its link's code as one the kiosk still shows (LIVE-R54), from the code's hash and the hashes
 * the kiosk's session lists. True where it cannot be told, as the kiosk checks the code anyway and a refused `open`
 * still ends in Skanna QR-koden igen: the phone cannot hash (`hash` null, plain http), or the list is empty or missing
 * (a kiosk that cannot hash, one that has not reported its first code yet, or a server of an older deploy).
 */
export function kioskCodeListed(hash: string | null, listed: readonly string[] | undefined): boolean {
  return hash === null || !listed?.length || listed.includes(hash);
}
