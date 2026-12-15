import { describe, expect, it } from 'vitest';
import { KIOSK_CODE_GOOD_MS, KIOSK_CODE_RENEW_MS, KIOSK_LINK_CODE, kioskCodeAccepted, kioskLinkCode, renewKioskCodes } from '@gp/core';

const T = 1_000_000;
const fresh = () => 'new';

describe("a free kiosk's codes (LIVE-R54)", () => {
  it('makes a code of 22 base64url characters', () => {
    expect(kioskLinkCode((n) => new Uint8Array(n).fill(255))).toMatch(KIOSK_LINK_CODE);
  });

  it('encodes its 16 bytes as base64url', () => {
    expect(kioskLinkCode((n) => Uint8Array.from({ length: n }, (_, i) => i))).toBe('AAECAwQFBgcICQoLDA0ODw');
  });

  it('shows a first code when it has none', () => {
    expect(renewKioskCodes([], T, fresh)).toEqual([{ code: 'new', shownAt: T }]);
  });

  it('keeps the same list before KIOSK_CODE_RENEW_MS has passed', () => {
    const shown = [{ code: 'a', shownAt: T }];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_RENEW_MS - 1, fresh)).toBe(shown);
  });

  it('puts a new code first once KIOSK_CODE_RENEW_MS has passed', () => {
    const shown = [{ code: 'a', shownAt: T }];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_RENEW_MS, fresh)).toEqual([
      { code: 'new', shownAt: T + KIOSK_CODE_RENEW_MS },
      { code: 'a', shownAt: T },
    ]);
  });

  it('drops a code once KIOSK_CODE_GOOD_MS has passed', () => {
    const shown = [
      { code: 'b', shownAt: T + KIOSK_CODE_GOOD_MS - 60_000 },
      { code: 'a', shownAt: T },
    ];

    expect(renewKioskCodes(shown, T + KIOSK_CODE_GOOD_MS, fresh).map((c) => c.code)).toEqual(['b']);
  });
});

describe('a code from a phone (LIVE-R55)', () => {
  const shown = [{ code: 'a', shownAt: T }];

  it('is taken when the kiosk showed it less than KIOSK_CODE_GOOD_MS ago', () => {
    expect(kioskCodeAccepted(shown, 'a', T + KIOSK_CODE_GOOD_MS - 1)).toBe(true);
  });

  it('is refused once KIOSK_CODE_GOOD_MS has passed', () => {
    expect(kioskCodeAccepted(shown, 'a', T + KIOSK_CODE_GOOD_MS)).toBe(false);
  });

  it('is refused when the kiosk never showed it', () => {
    expect(kioskCodeAccepted(shown, 'b', T)).toBe(false);
  });
});
