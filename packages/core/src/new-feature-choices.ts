// What a Superadmin's page of new features says and asks (docs/new-features.md, "Choices"; `/api/new-feature-choices`):
// whom each feature is on for, and from when.
import { z } from 'zod';
import type { NewFeature } from './features.ts';

/** When a choice turns its feature on: null once it has, at once or by a start time that came; else the time, in ms. */
export interface NewFeatureStart {
  startsAt: number | null;
}

/** An organisation or a user a feature is on for. */
export interface NewFeatureTarget extends NewFeatureStart {
  id: string;
  name: string;
  /** A user's organisations, by name. */
  orgs?: string[];
}

/** A feature and its choices, as `GET /api/new-feature-choices` lists them. */
export interface NewFeatureChoices {
  /** Its name in the code. */
  id: string;
  /** Its row in the list (features.ts); null for a name this server does not know, whose choices do nothing. */
  feature: NewFeature | null;
  /** For everyone; null when it is not. `bySetting`: nobody has made a choice, and the server's setting has it on. */
  everyone: (NewFeatureStart & { bySetting: boolean }) | null;
  orgs: NewFeatureTarget[];
  users: NewFeatureTarget[];
}

/** Whom a choice is for. */
export type NewFeatureKind = 'everyone' | 'org' | 'user';

/** A change somebody made, from the Superadmins' log. */
export interface NewFeatureChange {
  at: number;
  /** Who made it; null for an account since deleted. */
  by: string | null;
  what: 'on' | 'planned' | 'off';
  kind: NewFeatureKind;
  /** The organisation's or the user's name; null for everyone, and for one since deleted. */
  name: string | null;
  /** The start that was planned. */
  startsAt: number | null;
}

/** One feature (`GET /api/new-feature-choices/{feature}`), and the answer to every change of it: with its latest changes, newest first. */
export interface NewFeatureDetail extends NewFeatureChoices {
  changes: NewFeatureChange[];
}

/** `GET /api/new-feature-targets`: whom a feature can be turned on for, by name. */
export interface NewFeatureTargets {
  orgs: { id: string; name: string }[];
  users: { id: string; name: string; orgs: string[] }[];
}

/**
 * At once is said in words, and never by an empty time: a date field that came to nothing is NaN, which JSON writes as
 * null. A time is in ms; one in seconds reads as 1970, and is refused with every other year that cannot be meant.
 */
const startsAt = z.union([z.literal('now'), z.number().int().min(Date.UTC(2020, 0, 1)).max(Date.UTC(2100, 0, 1))]);

/** `PUT /api/new-feature-choices/{feature}`: one choice, made or changed; a time that has been is at once too. */
export const newFeatureChoiceRequest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('everyone'), startsAt }),
  z.object({ kind: z.enum(['org', 'user']), id: z.string().min(1).max(200), startsAt }),
]);
export type NewFeatureChoiceRequest = z.infer<typeof newFeatureChoiceRequest>;

/** `GET /api/new-features`: what is on for everyone, or in the organisation of the output or the kiosk it names. */
export interface NewFeaturesAnswer {
  newFeatures: readonly string[];
}
