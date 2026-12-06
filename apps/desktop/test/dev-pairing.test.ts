// GP_DEV_PAIR=1 lets devices in without a code (docs/sign-in-and-pairing.md): for development only, never in a packaged app.
import { describe, expect, it } from 'vitest';
import { devPairing } from '../src/host.ts';

describe('pairing without a code', () => {
  it('is on in a development build that sets GP_DEV_PAIR=1', () => {
    expect(devPairing(false, { GP_DEV_PAIR: '1' })).toBe(true);
  });

  it('is off in a packaged app, whatever its environment says', () => {
    expect(devPairing(true, { GP_DEV_PAIR: '1' })).toBe(false);
  });

  it('is off without GP_DEV_PAIR', () => {
    expect(devPairing(false, {})).toBe(false);
  });
});
