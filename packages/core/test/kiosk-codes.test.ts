import { describe, expect, it } from 'vitest';
import { KIOSK_CODE_GOOD_MS, KIOSK_CODE_RENEW_MS, KIOSK_DIGITS_WINDOW_MS, KIOSK_LINK_CODE, NO_DIGIT_TRIES, kioskCodeCheck, kioskCodeListed, kioskDigits, kioskLinkCode, renewKioskCodes, type KioskDigitTries } from '@gp/core';

const T = 1_000_000;
const fresh = () => ({ code: 'new', digits: '000000' });

describe("a free kiosk's codes (LIVE-R54)", () => {
  it('makes a code of 22 base64url characters', () => {
    expect(kioskLinkCode((n) => new Uint8Array(n).fill(255))).toMatch(KIOSK_LINK_CODE);
  });

  it('encodes its 16 bytes as base64url', () => {
    expect(kioskLinkCode((n) => Uint8Array.from({ length: n }, (_, i) => i))).toBe('AAECAwQFBgcICQoLDA0ODw');
  });

  it('shows a first code when it has none', () => {
    expect(renewKioskCodes([], T, fresh)).toEqual([{ code: 'new', digits: '000000', shownAt: T }]);
  });

  it('keeps the same list before KIOSK_CODE_RENEW_MS has passed', () => {
    const shown = [{ code: 'a', digits: '111111', shownAt: T }];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_RENEW_MS - 1, fresh)).toBe(shown);
  });

  it('puts a new code first once KIOSK_CODE_RENEW_MS has passed', () => {
    const shown = [{ code: 'a', digits: '111111', shownAt: T }];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_RENEW_MS, fresh)).toEqual([
      { code: 'new', digits: '000000', shownAt: T + KIOSK_CODE_RENEW_MS },
      { code: 'a', digits: '111111', shownAt: T },
    ]);
  });

  it('drops a code once KIOSK_CODE_GOOD_MS has passed', () => {
    const shown = [
      { code: 'b', digits: '222222', shownAt: T + KIOSK_CODE_GOOD_MS - 60_000 },
      { code: 'a', digits: '111111', shownAt: T },
    ];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_GOOD_MS, fresh).map((c) => c.code)).toEqual(['b']);
  });
});

describe('a code from a phone (LIVE-R55, R61)', () => {
  const shown = [{ code: 'a', digits: '123456', shownAt: T }];
  const check = (code: string, now = T, tries: KioskDigitTries = NO_DIGIT_TRIES) => kioskCodeCheck(shown, tries, code, now);
  const wrongTimes = (n: number) => Array.from({ length: n }).reduce<KioskDigitTries>((tries, _, i) => check('000000', T + i, tries).tries, NO_DIGIT_TRIES);

  it('is taken when the kiosk showed it less than KIOSK_CODE_GOOD_MS ago', () => {
    expect(check('a', T + KIOSK_CODE_GOOD_MS - 1).ok).toBe(true);
  });

  it('is refused once KIOSK_CODE_GOOD_MS has passed', () => {
    expect(check('a', T + KIOSK_CODE_GOOD_MS).ok).toBe(false);
  });

  it('is refused when the kiosk never showed it', () => {
    expect(check('b').ok).toBe(false);
  });

  it("takes the six digits shown with the QR code's code", () => {
    expect(check('123456').ok).toBe(true);
  });

  it('refuses the six digits once KIOSK_CODE_GOOD_MS has passed', () => {
    expect(check('123456', T + KIOSK_CODE_GOOD_MS).ok).toBe(false);
  });

  it('takes no digits for a minute after the fifth wrong within a minute', () => {
    const tries = wrongTimes(5);

    expect([check('123456', T + 10, tries).ok, check('123456', T + 4 + KIOSK_DIGITS_WINDOW_MS, tries).ok]).toEqual([false, true]);
  });

  it('still takes digits after four wrong', () => {
    expect(check('123456', T + 10, wrongTimes(4)).ok).toBe(true);
  });

  it("still takes the QR code's code while digits are refused", () => {
    expect(check('a', T + 10, wrongTimes(5)).ok).toBe(true);
  });

  it('forgets wrong digits older than a minute', () => {
    const tries = wrongTimes(4);

    expect(check('000000', T + KIOSK_DIGITS_WINDOW_MS + 3, tries).tries.lockedUntil).toBe(0);
  });
});

describe("a kiosk's six digits (LIVE-R61)", () => {
  it('are six, zeros kept', () => {
    expect(kioskDigits(() => new Uint8Array([0, 0, 0, 7]))).toBe('000007');
  });

  it('draws again a number in the uneven top of the range', () => {
    const draws = [new Uint8Array([255, 255, 255, 255]), new Uint8Array([0, 0, 0, 42])];

    expect(kioskDigits(() => draws.shift()!)).toBe('000042');
  });
});

describe("a phone's check of its link's code against the kiosk's list (LIVE-R54)", () => {
  it('takes a code whose hash the kiosk lists', () => {
    expect(kioskCodeListed('a'.repeat(32), ['b'.repeat(32), 'a'.repeat(32)])).toBe(true);
  });

  it('refuses a code whose hash the kiosk does not list', () => {
    expect(kioskCodeListed('a'.repeat(32), ['b'.repeat(32)])).toBe(false);
  });

  it('leaves the check to the kiosk when the list is empty', () => {
    expect(kioskCodeListed('a'.repeat(32), [])).toBe(true);
  });

  it('leaves the check to the kiosk when the session carries no list', () => {
    expect(kioskCodeListed('a'.repeat(32), undefined)).toBe(true);
  });

  it('leaves the check to the kiosk when the phone cannot hash', () => {
    expect(kioskCodeListed(null, ['b'.repeat(32)])).toBe(true);
  });
});
