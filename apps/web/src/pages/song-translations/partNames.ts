import { t } from '../../i18n.ts';

/**
 * The names of a song's parts, in its order: each its label, or its place without one ("Del 2"). Where two would be the
 * same, as a song's two Chorus, each has its place too, so a screen reader tells their fields apart.
 */
export function partNames(labels: (string | undefined)[]): string[] {
  const names = labels.map((label, i) => label ?? t('translation.part', { n: i + 1 }));
  return names.map((name, i) => (names.indexOf(name) === names.lastIndexOf(name) ? name : t('translation.partAt', { name, n: i + 1 })));
}
