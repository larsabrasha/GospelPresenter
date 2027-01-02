// What the shells share about mutations, now that the mutators are the Rust core's (crates/gp-core): who calls, a
// refusal, the limits the pages show, the settings' keys, and what the server and the pages read of a mutator's rows.
import { z } from 'zod';
import type { Role } from './permissions.ts';
import { readStoredJson } from './stored-json.ts';

export interface MutatorCtx {
  userId: string;
  role: Role;
  /**
   * The server's clock when it runs a push; absent on clients. It keeps a client's clock from purging the trash early
   * (`purgeExpiredTrash`) and a change's time from running ahead of it (`clampChangeTime`).
   */
  now?: number;
  /** The device whose push the server runs, by its sync client's id; absent on clients. */
  device?: string;
}

/**
 * How far ahead of the server's clock a device's time for a change may be (`clampChangeTime` in mutators/base.ts): a clock a
 * little fast is a device's own; one far ahead would lock a row against every later change (SYNC-R23).
 */
export const CLOCK_AHEAD_MS = 10 * 60_000;

/** What a refused change has kept (`MutationError.keep`): `settle` runs once the rest of its push has, of several for one `of` only the last one's. */
export interface Kept {
  of: string;
  settle: (now: number) => Promise<void>;
}

/**
 * Thrown for an expected refusal; the server records `code` and moves on. `keep` writes what of the refused change is
 * kept all the same: the server runs it in a transaction with the refusal, once the change's has been rolled back.
 */
export class MutationError extends Error {
  readonly code: string;
  readonly keep: (() => Promise<Kept>) | undefined;
  constructor(code: string, message = code, keep?: () => Promise<Kept>) {
    super(message);
    this.code = code;
    this.keep = keep;
  }
}

/** Limits of spec 02 and 03 (SONG-R7–R9, PRES-R10). Trashed rows do not count. */
export const LIMITS = { songs: 5000, partsPerSong: 50, arrangementsPerSong: 10, itemsPerPresentation: 100 } as const;

/**
 * The fields a person types, as the mutators check them: whether one may be left blank, and its most characters
 * (chars.ts). A name (a presentation's, an item's, a song's, an output's, a Bible's, a piece of song material's) is
 * required and trimmed; spec 03's `EventLocation` ≤ 100 and `EventDescription` ≤ 5000 (PRES-R9); a song's fields and
 * its parts' (SONG-R41); a label's text, which a part's label takes too, there optional; a link's address.
 */
export const FIELD_RULES = {
  name: { required: true, max: 200 },
  itemNote: { required: false, max: 200 },
  location: { required: false, max: 100 },
  description: { required: false, max: 5000 },
  author: { required: false, max: 200 },
  publisher: { required: false, max: 200 },
  ccli: { required: false, max: 20 },
  partContent: { required: false, max: 5000 },
  label: { required: true, max: 50 },
  arrangementName: { required: false, max: 100 },
  linkUrl: { required: true, max: 2000 },
} as const;

/** The most verses one Bible item holds. */
export const MAX_VERSES_PER_ITEM = 500;

/** The organisation setting that names its default theme. */
export const DEFAULT_THEME_SETTING = 'defaultThemeId';

export const REMOTE_CONTROL_SETTING = 'remoteControl';

/** Styrning utan konto (spec 04 LIVE-R63): `on` while a guest may present what is planned in a kiosk's room now. */
export const GUEST_CONTROL_SETTING = 'guestControl';

/** Uthyrning, an experiment a Superadmin turns on for one church (docs/planning.md, "Rentals"): `on` while it is. */
export const RENTALS_SETTING = 'rentals';

/**
 * Remote control for the whole organisation (TODO.md "Remote control for the
 * whole organisation"): never, the presenter's own toggle (LIVE-R39), or always.
 */
const remoteControlPolicySchema = z.enum(['never', 'presenter', 'always']);
export type RemoteControlPolicy = z.output<typeof remoteControlPolicySchema>;

/** The policy a stored value stands for; no row, or a value this build does not know, is the presenter's choice. */
export function remoteControlPolicy(value: string | null | undefined): RemoteControlPolicy {
  const parsed = remoteControlPolicySchema.safeParse(value);
  return parsed.success ? parsed.data : 'presenter';
}

/** Whether a session may be driven: the policy first, the window's toggle only when the policy leaves it to the presenter. */
export function remoteControlAllowed(policy: RemoteControlPolicy, toggle: boolean): boolean {
  return policy === 'always' || (policy === 'presenter' && toggle);
}

/** The pushes after which the live hub tells everyone again whether each session may be driven, and lets guests go (LIVE-R63). */
export const REMOTE_CONTROL_MUTATORS: readonly string[] = ['setRemoteControl', 'setGuestControl'];

/** The pushes after which the live hub tells the public outputs' pages again which languages there are (LIVE-R80), and which of them have a Bible (LIVE-R84). */
export const LANGUAGE_MUTATORS: readonly string[] = ['setSongLanguage', 'addTranslationLanguage', 'removeTranslationLanguage', 'setWatchBible', 'setBibleLanguage', 'deleteBible'];

/** The pushes after which the server looks its outputs up again. */
export const DISPLAY_MUTATORS: readonly string[] = ['createDisplay', 'newDisplayCode', 'renameDisplay', 'deleteDisplay'];

/** How a picture is edited: straightened, turned, flipped and cropped (a fraction of it). */
export interface ImageEdit {
  straighten: number;
  rotate: 0 | 90 | 180 | 270;
  flip: boolean;
  crop: { x: number; y: number; w: number; h: number };
}

export const CCLI_COLLECTION_SETTING = 'ccliCollection';

/** An entry's id: one per song, day and presentation (SONG-R50), so the same showing again adds nothing. */
export const ccliEntryId = (songId: string, date: string, presentationId: string) => `${songId}|${date}|${presentationId}`;

/** At most this many versions per song; the oldest go (SONG-R21). */
export const SONG_VERSION_LIMIT = 50;

/** A person's changes within this long of the newest version add none (SONG-R20). */
export const SONG_VERSION_WINDOW_MS = 30 * 60 * 1000;

const snapshotSchema = z.object({
  name: z.string(),
  author: z.string().nullable(),
  publisher: z.string().nullable(),
  year: z.number().nullable(),
  ccli: z.string().nullable(),
  parts: z.array(
    z.object({
      id: z.string(),
      labelId: z.string().nullable(),
      labelText: z.string().nullable(),
      labelColor: z.string().nullable(),
      content: z.string(),
      /** Only of a part that was gone from the song when its text came (SONG-R24): its place as the writer saw it, and their device, hashed. */
      gone: z.object({ index: z.number(), device: z.string() }).optional(),
    }),
  ),
  arrangements: z.array(z.object({ id: z.string(), name: z.string().nullable(), partIds: z.array(z.string()) })),
  /** The parts' translations; `sourceText` null where it is the part's text in this version. Absent before schema 39. */
  translations: z.array(z.object({ partId: z.string(), lang: z.string(), content: z.string(), sourceText: z.string().nullable() })).optional(),
});

/** What a version keeps: the song's fields, its parts in order with their labels, its arrangements in order, and the translations. */
export type SongSnapshot = z.infer<typeof snapshotSchema>;

export function parseSongSnapshot(data: string): SongSnapshot {
  return snapshotSchema.parse(readStoredJson(data));
}

/**
 * At most this many versions per event and per presentation; the oldest go (docs/planning.md, "History"). Fewer than
 * a song's: an event passes, and every version is on every device.
 */
export const HISTORY_VERSION_LIMIT = 20;

/**
 * An event's or a dated presentation's history is kept until this many days after its (last) day; then it goes, and
 * none is kept again. A presentation without a date keeps its history.
 */
export const HISTORY_DAYS = 30;

const entrySchema = z.union([z.object({ person: z.string(), name: z.string() }), z.object({ text: z.string() })]);
const eventSnapshotSchema = z.object({
  title: z.string(),
  date: z.string().nullable(),
  time: z.string().nullable(),
  endDate: z.string().nullable(),
  endTime: z.string().nullable(),
  place: z.string().nullable(),
  rooms: z.array(z.object({ id: z.string(), name: z.string() })),
  description: z.string().nullable(),
  note: z.string().nullable(),
  visibility: z.string(),
  calendarId: z.string().nullable(),
  renter: z.string().nullable(),
  renterContact: z.string().nullable(),
  fields: z.array(z.object({ id: z.string(), name: z.string(), entries: z.array(entrySchema) })),
});

/** What an event's version keeps: what it holds, its rooms by name as they were, and its fields in order. */
export type EventSnapshot = z.infer<typeof eventSnapshotSchema>;

export function parseEventSnapshot(data: string): EventSnapshot {
  return eventSnapshotSchema.parse(readStoredJson(data));
}

const presentationSnapshotSchema = z.object({
  name: z.string(),
  eventDate: z.string().nullable(),
  time: z.string().nullable(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  themeId: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      type: z.enum(['song', 'bible', 'image', 'audio', 'video', 'custom', 'header']),
      title: z.string(),
      sourceId: z.string(),
      arrangementId: z.string().nullable(),
      content: z.string().nullable(),
      overlayId: z.string().nullable(),
      note: z.string().nullable(),
    }),
  ),
});

/** What a presentation's version keeps: its details and theme, and its running order, each item whole, in order. */
export type PresentationSnapshot = z.infer<typeof presentationSnapshotSchema>;

export function parsePresentationSnapshot(data: string): PresentationSnapshot {
  return presentationSnapshotSchema.parse(readStoredJson(data));
}
