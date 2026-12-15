// The codes a free kiosk's QR code carries (spec 04, LIVE-R54, R55): the kiosk makes them, shows a new one every
// KIOSK_CODE_RENEW_MS while free, and opens a presentation only with one it first showed in the last KIOSK_CODE_GOOD_MS,
// so a photo of the screen does not open presentations from home next week. Kept in the kiosk's memory only: after a
// restart the old codes are gone, and the phone scans again. With each code come six digits (LIVE-R61), shown under the
// QR code for typing under Visning, good as long, and limited to five wrong tries a minute.

/** A new code every 2 minutes while the kiosk shows one. */
export const KIOSK_CODE_RENEW_MS = 2 * 60_000;
/** A code counts for 10 minutes from when it was first shown. */
export const KIOSK_CODE_GOOD_MS = 10 * 60_000;

/** Wrong digits within KIOSK_DIGITS_WINDOW_MS that make the kiosk take no digits for as long (LIVE-R61). */
export const KIOSK_DIGITS_TRIES = 5;
export const KIOSK_DIGITS_WINDOW_MS = 60_000;

/** A code the kiosk showed, its six digits, and when it first showed them. */
export interface ShownKioskCode {
  code: string;
  digits: string;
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
 * Six digits from the caller's random bytes, each value as likely as another: four bytes make a number, one in the
 * uneven top of the range is drawn again.
 */
export function kioskDigits(random: (n: number) => Uint8Array): string {
  const limit = Math.floor(2 ** 32 / 1_000_000) * 1_000_000;
  for (;;) {
    const [a, b, c, d] = random(4);
    const n = ((a! << 24) >>> 0) + (b! << 16) + (c! << 8) + d!;
    if (n < limit) return String(n % 1_000_000).padStart(6, '0');
  }
}

/**
 * The codes after `now`, newest first: a new one when none was shown or the newest is KIOSK_CODE_RENEW_MS old, and
 * none older than KIOSK_CODE_GOOD_MS. The same list when nothing changed, so a caller can tell.
 */
export function renewKioskCodes(shown: readonly ShownKioskCode[], now: number, fresh: () => Omit<ShownKioskCode, 'shownAt'>): readonly ShownKioskCode[] {
  const good = shown.filter((c) => now - c.shownAt < KIOSK_CODE_GOOD_MS);
  const newest = good[0];
  if (newest && now - newest.shownAt < KIOSK_CODE_RENEW_MS) return good.length === shown.length ? shown : good;
  return [{ ...fresh(), shownAt: now }, ...good];
}

/** The wrong digits a kiosk was sent in the last KIOSK_DIGITS_WINDOW_MS, and until when it takes none (LIVE-R61). */
export interface KioskDigitTries {
  wrong: readonly number[];
  lockedUntil: number;
}

export const NO_DIGIT_TRIES: KioskDigitTries = { wrong: [], lockedUntil: 0 };

/**
 * Whether a free kiosk takes `code` at `now`, and its tries after: the QR code's code or the six digits of one it
 * showed less than KIOSK_CODE_GOOD_MS ago. Digits count against the limit: the fifth wrong within a minute stops it
 * taking digits for a minute, the QR code's codes still counting, as they cannot be guessed.
 */
export function kioskCodeCheck(shown: readonly ShownKioskCode[], tries: KioskDigitTries, code: string, now: number): { ok: boolean; tries: KioskDigitTries } {
  const good = shown.filter((c) => now - c.shownAt < KIOSK_CODE_GOOD_MS);
  if (good.some((c) => c.code === code)) return { ok: true, tries };
  if (!/^\d{6}$/.test(code)) return { ok: false, tries };
  if (now < tries.lockedUntil) return { ok: false, tries };
  if (good.some((c) => c.digits === code)) return { ok: true, tries };
  const wrong = [...tries.wrong.filter((at) => now - at < KIOSK_DIGITS_WINDOW_MS), now];
  return { ok: false, tries: wrong.length >= KIOSK_DIGITS_TRIES ? { wrong: [], lockedUntil: now + KIOSK_DIGITS_WINDOW_MS } : { wrong, lockedUntil: tries.lockedUntil } };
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
