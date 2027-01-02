// The new features Lars has not approved yet (docs/new-features.md): on in the test environment, in development and in
// the tests, off everywhere else. The server decides which are on, from its own setting, and tells the web app; once a
// feature is approved, its row here goes, and the typecheck then finds every condition left on its name.

/**
 * A row of the list: what the feature is called, in Swedish and English, the issue's number, and the day the row was
 * added (`pnpm lint` tells of one older than 30 days).
 */
export interface NewFeature {
  title: { sv: string; en: string };
  issue: number;
  added: `${number}-${number}-${number}`;
}

export type NewFeatureList = Readonly<Record<string, NewFeature>>;

/** One line per feature. Taking a line away turns the feature on for everyone, production too: that is Lars's to say. */
export const NEW_FEATURES = {
  slideshowTranslations: { title: { sv: 'Bildspel och överlägg på gästens språk', en: "Slideshows and overlays in the guest's language" }, issue: 100, added: '2027-01-02' },
  otherShown: { title: { sv: 'Se vilken presentation som redan visas', en: 'See which presentation is already shown' }, issue: 170, added: '2027-01-02' },
} as const satisfies NewFeatureList;

/** A name in the list; with the list empty there is none, and no condition can be written. */
export type NewFeatureName = keyof typeof NEW_FEATURES;

/**
 * The features that are on where the server's setting is `setting`: all of the list for exactly `on`, none for anything
 * else, a missing setting too, so a forgotten one never shows a feature. `list` is the tests' own.
 */
export function newFeaturesOn<L extends NewFeatureList = typeof NEW_FEATURES>(setting: string | undefined, list: L = NEW_FEATURES as unknown as L): ReadonlySet<keyof L> {
  return new Set<keyof L>(setting === 'on' ? Object.keys(list) : []);
}
