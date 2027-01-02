// The list of new features not approved yet and who has them on (docs/new-features.md), with made-up names.
import { describe, expect, it } from 'vitest';
import { NEW_FEATURES, newFeaturesOn, type NewFeatureList, type NewFeatureName } from '../src/features.ts';

const MADE_UP = {
  singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' },
  paperMoon: { title: { sv: 'Pappersmåne', en: 'Paper moon' }, issue: 2, added: '2027-01-03' },
} as const satisfies NewFeatureList;

describe('newFeaturesOn', () => {
  it('has every feature in the list on where the setting is on', () => {
    expect([...newFeaturesOn('on', MADE_UP)]).toEqual(['singingFish', 'paperMoon']);
  });

  it.each([undefined, '', 'off', 'ON', ' on', 'true', '1', 'production', 'singingFish'])('has none on where the setting is %j', (setting) => {
    expect([...newFeaturesOn(setting, MADE_UP)]).toEqual([]);
  });
});

describe('the list', () => {
  it('has a name in both languages, an issue and a real day in every row', () => {
    const wrong = Object.entries(NEW_FEATURES as NewFeatureList).filter(
      ([, { title, issue, added }]) => !(title.sv.trim() && title.en.trim() && Number.isInteger(issue) && issue > 0 && !Number.isNaN(Date.parse(added)) && new Date(added).toISOString().startsWith(added)),
    );

    expect(wrong).toEqual([]);
  });
});

// Checked by `pnpm typecheck`, which fails on a `@ts-expect-error` with no error under it.
describe('a name, to the typecheck', () => {
  const on = newFeaturesOn('on', MADE_UP);

  it('is refused when it is misspelt', () => {
    // @ts-expect-error not in the list
    expect(on.has('singingFihs')).toBe(false);
  });

  it('is refused once its row is gone', () => {
    const left = newFeaturesOn<Omit<typeof MADE_UP, 'paperMoon'>>('on', { singingFish: MADE_UP.singingFish });
    // @ts-expect-error its row is gone
    expect(left.has('paperMoon')).toBe(false);
  });

  it("is refused in the app's own list, which has no such row", () => {
    // @ts-expect-error not in the list
    const name: NewFeatureName = 'singingFish';
    expect(newFeaturesOn('on').has(name)).toBe(false);
  });
});
