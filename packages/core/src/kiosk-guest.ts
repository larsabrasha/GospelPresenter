// A guest at a kiosk (spec 04 LIVE-R63 to R68; docs/kiosk.md "Without an account"): what is planned in the kiosk's room
// now, which a phone with no account may present, and the rows its pull gets (spec 01 PERM-R12), the presentation's
// alone. The server runs both on the organisation's database; the phone reads the rows through the core's views.
import { z } from 'zod';
import { KIOSK_DIGITS, KIOSK_LINK_CODE } from './live-protocol.ts';
import { DEFAULT_THEME_SETTING, REMOTE_CONTROL_SETTING } from './mutation.ts';
import { imageItemIds } from './slides.ts';
import { tableByName, type SyncedTableName } from './sync-sql.ts';
import { dayIn, instantOf, TIME_ZONE_SETTING, timeZoneOf } from './time-zone.ts';

/** How long before an event's start its presentation may be opened by a guest: the rehearsal and getting ready (Lars, 2026-12-16). */
export const GUEST_BEFORE_MS = 2 * 60 * 60_000;
/** How long an event with a start and no end is taken to run (Claude's proposal, not tried). */
export const GUEST_NO_END_MS = 3 * 60 * 60_000;

/**
 * The events that take a room and have a presentation, from the day before to the day after (`plannedHereParams`): an
 * event starting just after midnight, or one the evening before that has not ended, is near enough to count.
 */
export const PLANNED_HERE_SQL = `SELECT e.id, e.title, e.date, e.time, e.end_date, e.end_time, p.id AS presentation_id, p.name AS presentation_name
  FROM events e JOIN event_rooms r ON r.event_id = e.id JOIN presentations p ON p.id = e.presentation_id
  WHERE r.room_id = ? AND e.is_template = 0 AND e.deleted_at IS NULL AND p.deleted_at IS NULL AND p.is_template = 0
    AND e.date >= ? AND e.date <= ?`;

/** What is planned here now: the event, its time, and the presentation a guest may open. */
export interface PlannedHere {
  eventId: string;
  title: string;
  date: string;
  time: string | null;
  /** Its end time, if it has one; the guest's page shows it after the start (Lars, 2026-12-16). */
  endTime: string | null;
  /** When it starts, in ms since 1970: before it, the guest's page says it starts soon, not that it is on. */
  startsAt: number;
  presentationId: string;
  presentationName: string;
}

type Row = Record<string, unknown>;

const DAY_MS = 24 * 60 * 60_000;
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Minutes since 1970, counted as if UTC, of a wall clock `YYYY-MM-DD` and `HH:MM` (00:00 when none). */
function wallOf(date: string, time: string | null): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = time ? /^(\d{2}):(\d{2})/.exec(time) : null;
  if (!d || (time && !t)) return null;
  return Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), t ? Number(t[1]) : 0, t ? Number(t[2]) : 0) / 60_000;
}

/** The day `YYYY-MM-DD` that is `days` from the day the zone's clock shows at `at`. */
function dayFrom(zone: string, at: number, days: number): string {
  return new Date(wallOf(dayIn(zone, at), null)! * 60_000 + days * DAY_MS).toISOString().slice(0, 10);
}

/** The parameters of PLANNED_HERE_SQL: the room, and the days around `at` in `zone`. */
export function plannedHereParams(roomId: string, zone: string, at: number): unknown[] {
  return [roomId, dayFrom(zone, at, -1), dayFrom(zone, at, 1)];
}

/**
 * When an event of PLANNED_HERE_SQL may be opened by a guest (LIVE-R64): from GUEST_BEFORE_MS before its start to its
 * end, or GUEST_NO_END_MS after its start when it has none. An event with no time is the whole of its days. Null for
 * a row whose date does not read.
 */
function windowOf(r: Row, zone: string): { start: number; from: number; to: number } | null {
  const date = str(r.date);
  const time = str(r.time);
  const startWall = date ? wallOf(date, time) : null;
  if (startWall === null) return null;
  const start = instantOf(startWall, zone);
  const endDate = str(r.end_date);
  const endTime = str(r.end_time);
  // An end time is the end; an end day with no time, or a day with no time at all, runs to that day's end.
  const endWall = endTime ? wallOf(endDate ?? date!, endTime) : endDate || !time ? (wallOf(endDate ?? date!, null) ?? startWall) + 24 * 60 : null;
  const to = endWall === null ? start + GUEST_NO_END_MS : instantOf(endWall, zone);
  // An end at or before the start is taken as none.
  return { start, from: start - GUEST_BEFORE_MS, to: to > start ? to : start + GUEST_NO_END_MS };
}

/** What of `rows` (PLANNED_HERE_SQL) is planned here at `at` (LIVE-R64): of two at once, the one whose start is nearest. */
export function plannedHere(rows: readonly Row[], zone: string, at: number): PlannedHere | null {
  let best: { r: Row; distance: number; start: number } | null = null;
  for (const r of rows) {
    const w = windowOf(r, zone);
    if (!w || at < w.from || at >= w.to) continue;
    const distance = Math.abs(w.start - at);
    if (!best || distance < best.distance) best = { r, distance, start: w.start };
  }
  if (!best) return null;
  const r = best.r;
  return {
    eventId: String(r.id),
    title: String(r.title ?? ''),
    date: String(r.date),
    time: str(r.time),
    endTime: str(r.end_time),
    startsAt: best.start,
    presentationId: String(r.presentation_id),
    presentationName: String(r.presentation_name ?? ''),
  };
}

// ------------------------------------------------------------------ the guest's rows (spec 01 PERM-R12)

/** The settings a guest gets (Lars, 2026-12-16): the theme, remote control and the time zone; not CCLI or rentals. */
export const GUEST_SETTINGS: readonly string[] = [DEFAULT_THEME_SETTING, REMOTE_CONTROL_SETTING, TIME_ZONE_SETTING];

/** A query on the organisation's database, each row an object by column (the server's OrgStore.query). */
export type GuestQuery = (sql: string, params?: unknown[]) => Row[];

/** Ids one statement names at most: a Durable Object binds at most 100 values a statement. */
const CHUNK = 100;

/** `table`'s rows whose `column` is one of `ids`, every synced column. */
function rowsBy(q: GuestQuery, table: SyncedTableName, column: string, ids: readonly unknown[]): Row[] {
  const { columns } = tableByName.get(table)!;
  const unique = [...new Set(ids.filter((x) => typeof x === 'string' && x !== ''))];
  const out: Row[] = [];
  for (let at = 0; at < unique.length; at += CHUNK) {
    const chunk = unique.slice(at, at + CHUNK);
    out.push(...q(`SELECT ${columns.join(', ')} FROM ${table} WHERE ${column} IN (${chunk.map(() => '?').join(', ')}) ORDER BY id`, chunk));
  }
  return out;
}

/** Every row of `table`: the small ones a page reads whole (labels, themes, overlays). */
const allOf = (q: GuestQuery, table: SyncedTableName) => q(`SELECT ${tableByName.get(table)!.columns.join(', ')} FROM ${table} ORDER BY id`);

/** The blobs a row names: every SHA-256 in hex among its values, a picture's, a sound's, a video's or a page's. */
const HASHES = /\b[0-9a-f]{64}\b/g;

/**
 * The rows a guest's pull answers with (spec 01 PERM-R12), for the presentation `presentationId`: what the live
 * page's views read (presentationPageView, liveSlideView): the presentation and its items; the songs the items show
 * with their parts and arrangements; the labels; the pictures, audio, video and slideshows the items name; the themes;
 * the overlays and their pictures; and GUEST_SETTINGS. A Bible item keeps its verses in its own row (addBibleToPresentation
 * freezes them), so no Bible's text is needed. `hashes`: every blob those rows name, which the guest may fetch.
 */
export function guestRows(q: GuestQuery, presentationId: string): { rows: [SyncedTableName, Row[]][]; hashes: Set<string> } {
  const presentation = rowsBy(q, 'presentations', 'id', [presentationId]).filter((p) => p.deleted_at == null);
  const items = presentation.length ? rowsBy(q, 'presentation_items', 'presentation_id', [presentationId]) : [];
  const source = (type: string) => items.filter((i) => i.type === type).map((i) => i.source_id);
  const songIds = source('song');
  const overlays = allOf(q, 'overlays');
  const imageIds = [
    ...items.filter((i) => i.type === 'image').flatMap((i) => imageItemIds({ sourceId: String(i.source_id), content: typeof i.content === 'string' ? i.content : null })),
    ...overlays.map((o) => o.image_id),
  ];
  // In the order a row's references need (labels before parts, pictures before overlays, overlays before items).
  const rows: [SyncedTableName, Row[]][] = [
    ['org_settings', rowsBy(q, 'org_settings', 'id', GUEST_SETTINGS)],
    ['labels', allOf(q, 'labels')],
    ['themes', allOf(q, 'themes')],
    ['images', rowsBy(q, 'images', 'id', imageIds)],
    ['audios', rowsBy(q, 'audios', 'id', source('audio'))],
    ['videos', rowsBy(q, 'videos', 'id', source('video'))],
    ['custom_slides', rowsBy(q, 'custom_slides', 'id', source('custom'))],
    ['overlays', overlays],
    ['songs', rowsBy(q, 'songs', 'id', songIds)],
    ['song_parts', rowsBy(q, 'song_parts', 'song_id', songIds)],
    ['song_arrangements', rowsBy(q, 'song_arrangements', 'song_id', songIds)],
    ['presentations', presentation],
    ['presentation_items', items],
  ];
  const hashes = new Set<string>();
  for (const [, list] of rows) for (const r of list) for (const v of Object.values(r)) if (typeof v === 'string') for (const m of v.match(HASHES) ?? []) hashes.add(m);
  return { rows, hashes };
}

/** What is planned in `roomId` at `at`, by the organisation's own time zone (LIVE-R64): the database read, and `plannedHere`. */
export function plannedIn(q: GuestQuery, roomId: string, at: number): PlannedHere | null {
  const zone = timeZoneOf(q('SELECT value FROM org_settings WHERE id = ?', [TIME_ZONE_SETTING])[0]?.value);
  return plannedHere(q(PLANNED_HERE_SQL, plannedHereParams(roomId, zone, at)), zone, at);
}

// ------------------------------------------------------------------ the guest's API (spec 04 §12, §13)

/** What a guest's token starts with (AUTH-R23); then its kiosk's id, a dot, and 32 random bytes in base64url. */
export const GUEST_TOKEN_PREFIX = 'gpgt_';
export const GUEST_TOKEN = /^gpgt_([A-Za-z0-9_-]{22})\.[A-Za-z0-9_-]{43}$/;

export const GUEST_LIMITS = {
  /** How long a free kiosk has to open what a guest came in to open, before the guest's token no longer holds. */
  openMs: 60_000,
  /** How long a set of digits to take over shows on a presenting kiosk (LIVE-R66). */
  digitsMs: 60_000,
  /** A new set at most this often, so a photo of the printed code cannot fill the screen with digits from home. */
  digitsEveryMs: 10_000,
  /** Wrong digits from one address within `wrongWindowMs` that stop it for as long (LIVE-R66). */
  wrong: 5,
  wrongWindowMs: 60_000,
  /** Asks for digits never used, and wrong digits, from one address during one presentation, before a pause (LIVE-R67). */
  tries: 10,
  pauseMs: 5 * 60_000,
} as const;

/** What is planned here now, as a guest's page shows it: its one large button (spec 04 §12). */
export type GuestPlanned = Pick<PlannedHere, 'presentationId' | 'presentationName' | 'title' | 'date' | 'time' | 'endTime' | 'startsAt'>;

/**
 * `GET /api/guest/{kioskId}`: what a guest's page shows (spec 04 §12, §13). `off`: Styrning utan konto is off, the
 * policy is Aldrig, or the kiosk has no room, so it is for members only; a kiosk removed is a 404. `planned`, free: what
 * is planned here now; presenting: the presentation shown, if a guest may take it over (LIVE-R64), else null.
 */
export type GuestKiosk =
  | { state: 'off' }
  | { state: 'offline'; name: string }
  | { state: 'free' | 'presenting'; name: string; planned: GuestPlanned | null };

/** `POST /api/guest/{kioskId}/open`: a phone from the free kiosk's QR code opens what is planned here now (LIVE-R65). */
export const guestOpenRequest = z.object({ code: z.string().regex(KIOSK_LINK_CODE), presentationId: z.string().min(1).max(100) });

/** `POST /api/guest/{kioskId}/claim`: the digits the kiosk shows, typed on the printed QR code's page (LIVE-R66). */
export const guestClaimRequest = z.object({ digits: z.string().regex(KIOSK_DIGITS) });

/** The answer to an `open` or a `claim` taken: the guest's token (AUTH-R23), and the session and presentation it controls. */
export interface GuestEntry {
  token: string;
  sessionId: string;
  presentationId: string;
}
