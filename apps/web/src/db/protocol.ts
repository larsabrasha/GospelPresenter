import type { ImageEdit, RefusedChange, Role, VideoCodec, VideoType } from '@gp/core';

/** Who is signed in, as the database worker needs it (see auth/session.ts). */
export interface Session {
  userId: string;
  orgId: string;
  /** The role the server last gave; drives optimistic checks only. The server checks again. */
  role: Role;
  /** The session's bearer token. */
  token: string;
  /** The paired-device token, on a desktop host's LAN. */
  device: string | null;
  /** 'memory' keeps the database in memory even where OPFS exists (development and tests). */
  storage?: 'memory';
  /**
   * A desktop host's own window (docs/media-and-files.md, "The host's own window"): its server
   * on this machine holds everything, so the window keeps its database in memory and takes
   * pictures and audio from the server rather than keeping copies.
   */
  hostWindow?: true;
  /** The demo (docs/demo.md): the database stays in this browser, and nothing is synced, fetched or uploaded. */
  demo?: true;
}

export interface DbStatus {
  /** 'opfs'; 'host' for a host's own window, in memory by design; or 'memory' with the reason OPFS was not available. */
  storage: string;
  /** The poke socket is open, so changes arrive within a second. */
  connected: boolean;
  /** The last try to open it failed, and none has worked since: offline for certain (the core's sync driver). */
  unreachable: boolean;
  /** A sync with the server is under way. */
  syncing: boolean;
  /** The syncs that have failed since one last went all the way (syncWatch.ts). */
  failedRuns: number;
  /** What the last sync failed by: no answer, or an error (a file's too); null once one has gone all the way (the core's sync driver). */
  fault: 'offline' | 'failed' | null;
  /** The fault has lasted long enough to be said. */
  failing: boolean;
  pending: number;
  updateRequired: boolean;
  /** The server refused this device's credentials: sync has stopped and local edits wait (SYNC-A15). */
  authError: 'unauthenticated' | 'not-a-member' | 'device-not-paired' | null;
  /** Mutations the server refused, newest last. */
  rejected: RefusedChange[];
}

export type DbCall =
  | { op: 'open'; session: Session; locale: string; server: string }
  | { op: 'mutate'; name: string; args: unknown }
  | { op: 'query'; sql: string; params: unknown[] }
  | { op: 'view'; name: string; args: unknown }
  /** The ids of the songs that match, best first; all of them in library order for a blank query (SONG-R30–R33). */
  | { op: 'searchSongs'; query: string }
  | { op: 'status' }
  /** Adds a processed picture to the library (spec 05 "Media"): keep its blobs here, then `addImage`, uploaded before it is pushed. */
  | { op: 'addImage'; image: ImageImport }
  /** A library picture edited (MEDIA-R19): the edited blobs kept here, then `editImage`, uploaded before it is pushed. */
  | { op: 'editImage'; image: ImageEditImport }
  /** Keeps a picture here for a page of a slideshow or an overlay, not in Bilder: its blobs, uploaded before the page's save is pushed. */
  | { op: 'keepPicture'; image: ImageImport }
  /** Adds an audio file to the library, as it was picked (MEDIA-R5): kept here, uploaded before `addAudio` is pushed. */
  | { op: 'addAudio'; audio: AudioImport }
  /** Adds a file to a song's material (spec 02 "Song material"): kept here, uploaded before `addSongFile` is pushed. */
  | { op: 'addSongFile'; file: SongFileImport }
  /** A song's file, opened: this device's copy, else fetched now, checked by its hash and kept as cache. */
  | { op: 'openMedia'; hash: string }
  /** Records a video already uploaded (TODO.md "Video"): its still is kept here, the video only named; then `addVideo`. */
  | { op: 'addVideo'; video: VideoImport }
  /** Adds a rendered slide deck (D29): keep its pages' blobs here, then the deck's mutator, uploaded before it is pushed. */
  | { op: 'addSlides'; slides: SlidesImport }
  /** Imports a Bible zip (spec 05): parse and store here, then `importBible`, uploaded before it is pushed. */
  | { op: 'importBible'; data: Uint8Array }
  | { op: 'syncNow' }
  /**
   * This window presents a presentation (Starta presentation), or no longer does: its files are fetched
   * at once (docs/media-and-files.md, "Which files a device keeps"). Opening a presentation fetches nothing.
   */
  | { op: 'present'; presentationId: string | null }
  /** "Spara kommande presentationer offline", this device's choice, as the page keeps it. */
  | { op: 'keepComing'; on: boolean }
  /** The cache's limit on this device, in bytes (Lagring på den här enheten). */
  | { op: 'setBudget'; bytes: number }
  /** How this device's files are used: `StorageReport` and the limit. */
  | { op: 'storageReport' }
  /** "Rensa cache": drops what nothing wants now. */
  | { op: 'clearCache' }
  /** Keeps a presentation's files on this device whatever its date ("Tillgänglig offline"), or stops. */
  | { op: 'setPinned'; presentationId: string; on: boolean }
  /** "Gör tillgänglig offline" (true: false if the text could not be downloaded) or "Ta bort den nedladdade kopian". */
  | { op: 'keepBible'; bibleId: string; on: boolean }
  /** A host's own window only: a picture or audio file from the server, not stored. Null elsewhere, or if the server has none. */
  | { op: 'fetchMedia'; hash: string };

export type DbMessage =
  /** A fault of background work that was not the network (offline.ts), for the page to report. */
  | { type: 'error'; message: string }
  | { type: 'reply'; id: number; ok: true; value: unknown }
  /** `code`: why the core refused it, when it did (MutationError). */
  | { type: 'reply'; id: number; ok: false; error: string; code?: string }
  /** The database changed; `tables` are those it wrote, or every one when not given. */
  | { type: 'changed'; tables?: string[] }
  | { type: 'status'; status: DbStatus };

export interface BibleImportResult {
  name: string;
  abbreviation: string;
  verses: number;
  /** A translation with this abbreviation was there already and has been replaced (BIBLE-R5). */
  replaced: boolean;
  /** The server could not be reached: the translation is here, and goes to the server once it can be. */
  queued: boolean;
}

/** A picture the page has fitted and re-encoded (`media/process.ts`), ready to be kept and synced. */
export interface ImageImport {
  id: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  full: Uint8Array;
  thumb: Uint8Array;
}

/** A picture edited from its original (MEDIA-R19): the edited picture's two sizes, and the edit that made them. */
export interface ImageEditImport {
  id: string;
  contentType: 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  full: Uint8Array;
  thumb: Uint8Array;
  edit: ImageEdit;
}

/** Where a rendered PDF goes: a new slideshow of the library, one put in a presentation too, or a slideshow's new pages. */
export type SlidesTarget = { deckId: string; into: 'library' | 'replace' | { presentationId: string; itemId: string; afterItemId: string | null } };

/** A PDF the page has rendered (`media/slides.ts`), ready to be kept and added. */
export interface SlidesImport extends SlidesTarget {
  fileName: string;
  contentType: 'image/jpeg' | 'image/webp';
  pages: { full: Uint8Array; thumb: Uint8Array }[];
}

/** A PDF or an audio file picked for a song's material, as it was picked. */
export interface SongFileImport {
  id: string;
  songId: string;
  title: string;
  /** What its bytes say it is, not what the browser guessed. */
  contentType: 'application/pdf' | AudioImport['contentType'];
  bytes: Uint8Array;
}

export interface AudioImport {
  id: string;
  fileName: string;
  /** What its bytes say it is (`sniffAudio`), not what the browser guessed. */
  contentType: 'audio/mpeg' | 'audio/wav' | 'audio/ogg' | 'audio/mp4' | 'audio/webm' | 'audio/x-m4a';
  bytes: Uint8Array;
}

/**
 * A video the page has read and uploaded (`media/video.ts`): the video itself is on the server
 * already and is never kept on a device; its still, in a picture's two sizes, is kept and
 * uploaded before `addVideo` is pushed, as a picture's blobs are.
 */
export interface VideoImport {
  id: string;
  fileName: string;
  contentType: VideoType;
  codec: VideoCodec;
  hash: string;
  size: number;
  /** Milliseconds. */
  duration: number;
  width: number;
  height: number;
  stillType: 'image/jpeg' | 'image/webp';
  still: Uint8Array;
  thumb: Uint8Array;
}
