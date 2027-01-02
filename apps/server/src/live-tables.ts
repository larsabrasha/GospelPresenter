import { canvasOfPublicSlide, type Canvas, type LiveOwnState, type LiveSessionInfo, type LiveVideoState, type PublicSlide, type WatchEvent } from '@gp/core';

// The live hub's server-only tables (spec 04), and how a session's row reads.

export interface LiveStore {
  query(sql: string, params?: unknown[]): Record<string, unknown>[];
}

const DDL = [
  // `kiosk`: a kiosk's session (LIVE-R53), its owner the kiosk; `changed_at`, its last slide change (LIVE-R58); `codes`,
  // a free kiosk's codes still good, hashed (LIVE-R54). The guest mode's (LIVE-R63 to R68, live-guest.ts), never sent
  // on: `opened_at`, when the kiosk last began showing what it shows (or stood free); `digits`, a free kiosk's six digits;
  // `guest_hash`, `guest_presentation` and `guest_at`, the guest's token and what it may control; `take_digits` and
  // `take_at`, the digits shown for a take-over and when they were made. `features`, the new features that were on as it
  // began to show its presentation, a JSON list; null until the answer has come (live-features.ts).
  `CREATE TABLE IF NOT EXISTS live_sessions (
     id TEXT PRIMARY KEY NOT NULL, owner_user_id TEXT NOT NULL, presentation_id TEXT,
     presentation_name TEXT NOT NULL, device_name TEXT NOT NULL, remote INTEGER NOT NULL,
     pointer TEXT NOT NULL, owner_seen_at INTEGER NOT NULL, slide TEXT, audio TEXT, canvas TEXT, video TEXT,
     kiosk INTEGER NOT NULL DEFAULT 0, changed_at INTEGER NOT NULL DEFAULT 0, codes TEXT,
     opened_at INTEGER NOT NULL DEFAULT 0, digits TEXT, guest_hash TEXT, guest_presentation TEXT, guest_at INTEGER,
     take_digits TEXT, take_at INTEGER, features TEXT)`,
  // Which session an output sends from: at most one (LIVE-R23); `active_at`, its session's last slide change since it was bound (LIVE-R43).
  `CREATE TABLE IF NOT EXISTS live_bindings (display_id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, active_at INTEGER NOT NULL)`,
  // Temporary screens paired with the organisation (spec 04 §5), each for the session that paired it.
  `CREATE TABLE IF NOT EXISTS live_screens (id TEXT PRIMARY KEY NOT NULL, n INTEGER NOT NULL, session_id TEXT NOT NULL)`,
  // Saved screens let go for idling (LIVE-R43): not bound to that session again until its owner has switched them off.
  `CREATE TABLE IF NOT EXISTS live_released (display_id TEXT NOT NULL, session_id TEXT NOT NULL, PRIMARY KEY (display_id, session_id))`,
  // Saved screens switched off for being away, and the session they come back to (LIVE-R24, live-rejoin.ts).
  `CREATE TABLE IF NOT EXISTS live_away (display_id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, code TEXT NOT NULL, dropped_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_rejoined (display_id TEXT NOT NULL, session_id TEXT NOT NULL, unheard INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (display_id, session_id))`,
  // A guest's tries by address (LIVE-R66, R67; live-guest.ts): `key` names the kiosk, the address and what is counted.
  `CREATE TABLE IF NOT EXISTS live_guest_tries (key TEXT PRIMARY KEY NOT NULL, n INTEGER NOT NULL, first_at INTEGER NOT NULL, locked_until INTEGER NOT NULL)`,
  // The log of owners lost and back (live-owner-log.ts): `lost_at`, since when one is away; `since` and `n`, the lines its session wrote in this window.
  `CREATE TABLE IF NOT EXISTS live_owner_log (session_id TEXT PRIMARY KEY NOT NULL, lost_at INTEGER, since INTEGER NOT NULL, n INTEGER NOT NULL)`,
];

/** Makes the tables; a table made before audio, the canvas, video, kiosks, their codes or guests is simply made again, as sessions are short-lived. */
export function prepareLiveTables(store: LiveStore): void {
  for (const d of DDL) store.query(d);
  if (!(store.query(`SELECT 1 FROM pragma_table_info('live_sessions') WHERE name = 'take_at'`).length)) {
    store.query('DROP TABLE live_sessions');
    store.query(DDL[0]!);
  }
  // Added, not made again: a showing under way as the server is updated goes on.
  if (!store.query(`SELECT 1 FROM pragma_table_info('live_sessions') WHERE name = 'features'`).length) store.query('ALTER TABLE live_sessions ADD COLUMN features TEXT');
  if (!store.query(`SELECT 1 FROM pragma_table_info('live_bindings') WHERE name = 'active_at'`).length) {
    store.query('DROP TABLE live_bindings');
    store.query(DDL[1]!);
  }
}

/** A session as `live_sessions` holds it. */
export interface SessionRow {
  id: string;
  owner_user_id: string;
  presentation_id: string | null;
  presentation_name: string;
  device_name: string;
  remote: number;
  pointer: string;
  owner_seen_at: number;
  slide: string | null;
  audio: string | null;
  video: string | null;
  canvas: string | null;
  kiosk: number;
  changed_at: number;
  codes: string | null;
  opened_at: number;
  digits: string | null;
  guest_hash: string | null;
  guest_presentation: string | null;
  guest_at: number | null;
  take_digits: string | null;
  take_at: number | null;
  features: string | null;
}

/** A session by its id; undefined where it has ended. */
export const sessionRow = (store: LiveStore, id: string) => store.query('SELECT * FROM live_sessions WHERE id = ?', [id])[0] as SessionRow | undefined;

/** The session an output shows; undefined where it shows none. */
export const boundRow = (store: LiveStore, displayId: string) =>
  store.query('SELECT s.* FROM live_bindings b JOIN live_sessions s ON s.id = b.session_id WHERE b.display_id = ?', [displayId])[0] as SessionRow | undefined;

/** The public slide a session shows (LIVE-R32); null without a session, or black. */
export function slideOf(row: SessionRow | undefined): PublicSlide | null {
  return row?.slide ? (JSON.parse(row.slide) as PublicSlide) : null;
}

/**
 * What a public output's page is sent of it: the slide with its pointer's `rev`, or that it waits (LIVE-R14). A Bible
 * slide's translations are the server's to add (live-bible.ts), so any that were reported are left out.
 */
export function slideEvent(row: SessionRow | undefined): WatchEvent {
  const slide = slideOf(row);
  if (slide?.kind === 'bible') delete slide.translations;
  return slide ? { type: 'slide', slide, rev: (JSON.parse(row!.pointer) as LiveOwnState['pointer']).rev } : { type: 'idle' };
}

/**
 * The canvas with its video's moment on the server's clock: the owner's
 * report says where the video was as it was sent, and a screen whose clock
 * is wrong still follows, since every canvas event carries the server's time.
 */
function stampVideo(canvas: Canvas, now: number): Canvas {
  const video = canvas.slide?.video;
  return video ? { ...canvas, slide: { ...canvas.slide!, video: { ...video, at: now } } } : canvas;
}

/** The canvas a session's paired screens draw (spec 04 §5); from an owner that reports none (an older build), the public slide's. */
export function canvasOf(row: SessionRow | undefined): Canvas | null {
  if (row?.canvas) return JSON.parse(row.canvas) as Canvas;
  const slide = slideOf(row);
  return slide ? canvasOfPublicSlide(slide) : null;
}

/**
 * Writes the owner's report as the session's row; `slide` is the report's slide as JSON, as the caller compares it.
 * `changed`: the report changed what shows, so `changed_at` moves (LIVE-R58); `kiosk`, the owner is a kiosk. Another
 * presentation, or none, moves `opened_at`, drops the new features, to be asked for anew (live-features.ts), and ends a
 * guest's token unless it is the one the guest opened (AUTH-R23).
 */
export function saveSession(store: LiveStore, ownerUserId: string, state: LiveOwnState, slide: string | null, now: number, o: { kiosk: boolean; changed: boolean }): void {
  store.query(
    `INSERT INTO live_sessions (id, owner_user_id, presentation_id, presentation_name, device_name, remote, pointer, owner_seen_at, slide, audio, canvas, video, kiosk, changed_at, codes, digits, opened_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET presentation_id = excluded.presentation_id, presentation_name = excluded.presentation_name,
       device_name = excluded.device_name, remote = excluded.remote, pointer = excluded.pointer, owner_seen_at = excluded.owner_seen_at,
       slide = excluded.slide, audio = excluded.audio, canvas = excluded.canvas, video = excluded.video, codes = excluded.codes,
       digits = excluded.digits,
       changed_at = CASE WHEN ? THEN excluded.changed_at ELSE live_sessions.changed_at END,
       opened_at = CASE WHEN live_sessions.presentation_id IS excluded.presentation_id THEN live_sessions.opened_at ELSE excluded.opened_at END,
       guest_hash = CASE WHEN live_sessions.presentation_id IS excluded.presentation_id OR live_sessions.guest_presentation IS excluded.presentation_id
         THEN live_sessions.guest_hash END,
       take_digits = CASE WHEN live_sessions.presentation_id IS excluded.presentation_id THEN live_sessions.take_digits END,
       features = CASE WHEN live_sessions.presentation_id IS excluded.presentation_id THEN live_sessions.features END`,
    [
      state.sessionId,
      ownerUserId,
      state.presentationId,
      state.presentationName,
      state.deviceName,
      state.remote ? 1 : 0,
      JSON.stringify(state.pointer),
      now,
      slide,
      state.audio ? JSON.stringify(state.audio) : null,
      state.canvas ? JSON.stringify(stampVideo(state.canvas, now)) : null,
      state.video ? JSON.stringify(state.video) : null,
      o.kiosk ? 1 : 0,
      now,
      o.kiosk && state.codes.length ? JSON.stringify(state.codes) : null,
      o.kiosk && state.digits.length ? JSON.stringify(state.digits) : null,
      now,
      o.changed ? 1 : 0,
    ],
  );
}

/** A session as the operators' windows list it. */
export function sessionInfoOf(r: SessionRow, outputs: LiveSessionInfo['outputs'], remote: boolean, ownerOnline: boolean): LiveSessionInfo {
  return {
    id: r.id,
    presentationId: r.presentation_id,
    ...(r.kiosk ? { kiosk: r.owner_user_id } : {}),
    presentationName: r.presentation_name,
    deviceName: r.device_name,
    remote,
    ownerOnline,
    pointer: JSON.parse(r.pointer) as LiveSessionInfo['pointer'],
    outputs,
    audio: r.audio ? (JSON.parse(r.audio) as LiveSessionInfo['audio']) : null,
    video: r.video ? (JSON.parse(r.video) as LiveVideoState) : null,
    ...(r.kiosk ? { codes: r.codes ? (JSON.parse(r.codes) as string[]) : [] } : {}),
  };
}
