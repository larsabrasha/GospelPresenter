// Which new features a desktop host has on (docs/new-features.md): the list's in development, none in a packaged app.
// With a made-up row, as the app's own list may be empty.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEW_FEATURES } from '@gp/core';
import { hostNewFeatures } from '../src/host.ts';

describe("a desktop host's new features", () => {
  const list = NEW_FEATURES as Record<string, unknown>;
  beforeAll(() => void (list.singingFish = { issue: 1, added: '2027-01-02' }));
  afterAll(() => void delete list.singingFish);

  it('are on in a development build that sets GP_NEW_FEATURES=on', () => {
    expect([...hostNewFeatures(false, { GP_NEW_FEATURES: 'on' })]).toContain('singingFish');
  });

  it('are off in a packaged app, whatever its environment says', () => {
    expect([...hostNewFeatures(true, { GP_NEW_FEATURES: 'on' })]).toEqual([]);
  });

  it('are off without GP_NEW_FEATURES', () => {
    expect([...hostNewFeatures(false, {})]).toEqual([]);
  });
});
