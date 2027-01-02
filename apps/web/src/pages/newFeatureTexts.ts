// What the Superadmin's page of new features (NewFeatures.tsx, NewFeatureDetail.tsx) says of a feature's choices, and
// what its date and time mean.
import { clockIn, instantOf, newFeatureChoiceRequest, type NewFeatureChange, type NewFeatureChoices, type NewFeatureStart } from '@gp/core';
import { language, locale, t } from '../i18n.ts';

/** The zone the start times are written and shown in: the device's own. */
export const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What the feature is called; its name in the code where this server does not know it. */
export const featureTitle = (f: NewFeatureChoices): string => f.feature?.title[language()] ?? f.id;

/** "11 jan. 2027 09:00", on one line. */
export const timeText = (ms: number): string =>
  new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replaceAll(' ', '\u00a0');

/** "2 jan. 2027", of a day written `YYYY-MM-DD`. */
export const dayText = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(), { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

const isOn = (c: NewFeatureStart) => c.startsAt === null;

/** Whether the feature is on for anyone now. */
export const onForAny = (f: NewFeatureChoices): boolean => [f.everyone, ...f.orgs, ...f.users].some((c) => c && isOn(c));

/** Whom the feature is on for now: "På för alla", "På för 1 organisation och 2 användare" or "Av". */
export function onText(f: NewFeatureChoices): string {
  if (f.everyone && isOn(f.everyone)) return t('newFeatures.onAll');
  const orgs = f.orgs.filter(isOn).length;
  const users = f.users.filter(isOn).length;
  const counted = [
    ...(orgs ? [orgs === 1 ? t('newFeatures.org1') : t('newFeatures.orgN', { n: orgs })] : []),
    ...(users ? [users === 1 ? t('newFeatures.user1') : t('newFeatures.userN', { n: users })] : []),
  ];
  if (!counted.length) return t('newFeatures.off');
  return t('newFeatures.onSome', { who: counted.length === 2 ? t('newFeatures.and', { a: counted[0]!, b: counted[1]! }) : counted[0]! });
}

/** The next start to come, and how many after it: "Slås på för Exempelkyrkan 11 jan. 2027 09:00, och 2 till"; null for none. */
export function plannedText(f: NewFeatureChoices): string | null {
  const planned = [...(f.everyone ? [{ ...f.everyone, name: t('newFeatures.everyoneIn') }] : []), ...f.orgs, ...f.users]
    .flatMap(({ name, startsAt }) => (startsAt === null ? [] : [{ name, startsAt }]))
    .toSorted((a, b) => a.startsAt - b.startsAt);
  const [first] = planned;
  if (!first) return null;
  const next = { who: first.name, time: timeText(first.startsAt) };
  return planned.length > 1 ? t('newFeatures.plannedMore', { ...next, n: planned.length - 1 }) : t('newFeatures.planned', next);
}

/** A line of Senaste ändringar: "Slog på för Exempelkyrkan". */
export function changeText(c: NewFeatureChange): string {
  const who = c.name ?? t('newFeatures.everyoneIn');
  if (c.what === 'on') return t('newFeatures.changeOn', { who });
  if (c.what === 'off') return t('newFeatures.changeOff', { who });
  return t('newFeatures.changePlanned', { who, time: c.startsAt === null ? '' : timeText(c.startsAt) });
}

/** The date and the time the fields start with: the choice's own, else the next whole hour. */
export function startFields(startsAt: number | null, zone: string, now: number): { day: string; time: string } {
  const [day, time] = clockIn(zone, startsAt ?? (Math.floor(now / 3_600_000) + 1) * 3_600_000).split('T');
  return { day: day!, time: time! };
}

/** The instant the fields mean in `zone`; null for an empty or a half-written date, which never reads as "at once". */
export function startOf(day: string, time: string, zone: string): number | null {
  const wall = Date.parse(`${day}T${time}:00Z`);
  if (Number.isNaN(wall)) return null;
  const startsAt = instantOf(wall / 60_000, zone);
  return newFeatureChoiceRequest.safeParse({ kind: 'everyone', startsAt }).success ? startsAt : null;
}
