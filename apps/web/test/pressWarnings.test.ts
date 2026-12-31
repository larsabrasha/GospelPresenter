import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { t } from '../src/i18n.ts';
import { pressWarnings } from '../src/live/pressWarnings.ts';

// What a controller's presses say when they may not have reached the screen (issue 73), one toast at a time, 3 s each.

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const warnings = () => {
  const said: string[] = [];
  return { said, warn: pressWarnings((text) => said.push(text)) };
};

it('the long warning stands its 3 s before a press without contact may take its place', () => {
  const { said, warn } = warnings();
  warn.unconfirmed();

  vi.advanceTimersByTime(2_900);
  warn.notSent();
  const early = [...said];
  vi.advanceTimersByTime(100);
  warn.notSent();

  expect([early, said]).toEqual([[t('remote.unconfirmed')], [t('remote.unconfirmed'), t('remote.notSent')]]);
});

it('quick presses without contact give one warning while it shows, then another', () => {
  const { said, warn } = warnings();

  for (let i = 0; i < 40; i++) {
    warn.notSent();
    vi.advanceTimersByTime(100);
  }

  expect(said).toEqual([t('remote.notSent'), t('remote.notSent')]);
});

it('a press that was sent and not confirmed is told at once, whatever shows', () => {
  const { said, warn } = warnings();
  warn.notSent();

  warn.unconfirmed();

  expect(said).toEqual([t('remote.notSent'), t('remote.unconfirmed')]);
});
