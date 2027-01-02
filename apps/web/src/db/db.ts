import { MutationError, type MutatorArgs, type MutatorName, type Picture } from '@gp/core';
import type { StorageReport } from '@gp/sync/client';
import type { AudioImport, VideoImport, BibleImportResult, DbCall, DbMessage, DbStatus, ImageEditImport, ImageImport, Session, SlidesImport, SongFileImport } from './protocol.ts';
import type { MediaBytes, ReadDb } from './share.ts';
import { playVideosOf } from './videoFolders.ts';
import { locale } from '../i18n.ts';
import { serverOrigin } from '../server.ts';
import { note } from '../report/trail.ts';
import { reportClientError } from '../clientErrors.ts';
import { beforeLeaving } from '../leaving.ts';

/** The calls that change something: what a page that leaves waits for, and not for what it reads or downloads. */
const WRITES: ReadonlySet<DbCall['op']> = new Set(['mutate', 'importBible', 'addImage', 'editImage', 'keepPicture', 'addAudio', 'addSongFile', 'addVideo', 'addSlides', 'setPinned']);

/** The page's handle on its database worker, which owns the database and syncs it. */
export class Db implements ReadDb {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private waiting = new Map<number, { op: DbCall['op']; resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  /** The worker's last status: what the page knows without asking, as it must when it is closed. */
  private last: DbStatus | undefined;
  private next = 1;
  private changeListeners = new Set<(tables?: ReadonlySet<string>) => void>();
  private statusListeners = new Set<(s: DbStatus) => void>();
  /** When this window last wrote, so a page can tell its own changes from another session's. */
  lastWriteAt = 0;

  constructor() {
    this.worker.addEventListener('message', (e: MessageEvent<DbMessage>) => {
      const m = e.data;
      if (m.type === 'changed') {
        const tables = m.tables && new Set(m.tables);
        for (const fn of this.changeListeners) fn(tables);
      } else if (m.type === 'status') {
        this.last = m.status;
        for (const fn of this.statusListeners) fn(m.status);
      }
      // Reported once a page (clientErrors.ts), however often the work tries again.
      else if (m.type === 'error') reportClientError(new Error(`database worker: ${m.message}`));
      else {
        const w = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if (m.ok) w?.resolve(m.value);
        else w?.reject(m.code ? new MutationError(m.code, m.error) : new Error(m.error));
      }
    });
    // A worker that fails to load or throws outside a call answers nothing: every call waiting on it fails with
    // the reason, so the start says what went wrong rather than waiting for ever.
    this.worker.addEventListener('error', (e: ErrorEvent) => {
      const error = new Error(`database worker: ${e.message || 'failed to load'}`);
      this.dead = error;
      for (const w of this.waiting.values()) w.reject(error);
      this.waiting.clear();
    });
  }

  /** Why the worker can answer nothing any more: every later call fails with it rather than waiting for ever. */
  private dead: Error | null = null;

  private call<T>(c: DbCall): Promise<T> {
    if (this.dead) return Promise.reject(this.dead);
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { op: c.op, resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ id, call: c });
    });
  }

  /** Opens the session's database and starts syncing it. */
  open(session: Session): Promise<string> {
    playVideosOf(session);
    // A page that leaves (a reload, as a change of language or organisation makes) lets go of its database file at
    // once: iOS's web view kept the old page's worker, and the file's lock with it, past a reload, and the new page waited
    // for it with a blank screen (the phone app, 2026-11-03). Only where there is a file: a host window's database is in
    // memory, and ending its worker there left a reload under load hanging in the e2e tests.
    // The page's editors save first (`beforeLeaving`), and the worker ends once it has written what it was sent: ended at
    // once, it lost the last words typed on an iPhone, which sends no `beforeunload` (the review, 2026-11-09). A page
    // kept for going back (`persisted`) keeps its worker, but lets go of the file as a hidden tab does (letGo.ts): a
    // page out of sight may be suspended, and could then never hand the file to another tab.
    if (!session.hostWindow && session.storage !== 'memory') {
      const away = (on: boolean) => this.worker.postMessage({ away: on });
      if (document.visibilityState === 'hidden') away(true);
      document.addEventListener('visibilitychange', () => away(document.visibilityState === 'hidden'));
      addEventListener('pageshow', (e) => {
        if (e.persisted) away(document.visibilityState === 'hidden');
      });
      addEventListener('pagehide', (e) => {
        if (e.persisted) return away(true);
        for (const flush of beforeLeaving) void flush();
        // After the saves the flushes start, which post in a microtask of their own.
        queueMicrotask(() => this.worker.postMessage({ close: true }));
      });
    }
    return this.call({ op: 'open', session, locale: locale(), server: serverOrigin() });
  }

  mutate<N extends MutatorName>(name: N, args: MutatorArgs<N>): Promise<void> {
    this.lastWriteAt = Date.now();
    note('change', name); // the change's name only, never its arguments (docs/bug-reports.md)
    return this.call({ op: 'mutate', name, args });
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.call({ op: 'query', sql, params });
  }

  view<T>(name: string, args: unknown): Promise<T> {
    return this.call({ op: 'view', name, args });
  }

  /** Song search in the database's worker: the ids of the hits, best first (SONG-R30–R33). */
  searchSongs(query: string): Promise<string[]> {
    return this.call({ op: 'searchSongs', query });
  }

  /** Imports a Bible zip; rejects with the core's reason as the message if it cannot (`bibleImportView`). */
  importBible(data: Uint8Array): Promise<BibleImportResult> {
    return this.call({ op: 'importBible', data });
  }

  /** Keeps a processed picture here and adds it to the library, online or not; it is uploaded when the server can be reached. */
  /** Keeps a picture here for a page, its own (docs/custom-slides.md); the hashes of its blobs. */
  keepPicture(image: ImageImport): Promise<Picture> {
    return this.call({ op: 'keepPicture', image });
  }

  addImage(image: ImageImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'addImage', image });
  }

  /** Shows a library picture edited (MEDIA-R19): its blobs kept here, uploaded before the edit is pushed. */
  editImage(image: ImageEditImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'editImage', image });
  }

  /** Keeps an audio file here and adds it to the library, online or not. */
  addAudio(audio: AudioImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'addAudio', audio });
  }

  /** Keeps a song's file (a PDF or a recording) here and adds it to the song's material, online or not. */
  addSongFile(file: SongFileImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'addSongFile', file });
  }

  /** A song's file, opened: from this device, else fetched now and kept as cache; null when it cannot be had. */
  openMedia(hash: string): Promise<MediaBytes | null> {
    return this.call({ op: 'openMedia', hash });
  }

  /** Records an uploaded video in the library; its still is kept here and uploaded before the add is pushed. */
  addVideo(video: VideoImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'addVideo', video });
  }

  /** Keeps a rendered slide deck's pages here and adds it as an item, online or not. */
  addSlides(slides: SlidesImport): Promise<void> {
    this.lastWriteAt = Date.now();
    return this.call({ op: 'addSlides', slides });
  }

  /** Tells the database that a page has a presentation open, so its pictures and audio are fetched now. */
  present(presentationId: string | null): Promise<void> {
    return this.call({ op: 'present', presentationId });
  }

  setBudget(bytes: number): Promise<void> {
    return this.call({ op: 'setBudget', bytes });
  }

  storageReport(): Promise<StorageReport & { budget: number }> {
    return this.call({ op: 'storageReport' });
  }

  clearCache(): Promise<void> {
    return this.call({ op: 'clearCache' });
  }

  /** "Spara kommande presentationer offline" on this device, on or off. */
  keepComing(on: boolean): Promise<void> {
    return this.call({ op: 'keepComing', on });
  }

  setPinned(presentationId: string, on: boolean): Promise<void> {
    return this.call({ op: 'setPinned', presentationId, on });
  }

  /** Keeps a translation's text on this device, downloaded now (false if it could not be), or removes the copy. */
  keepBible(bibleId: string, on: boolean): Promise<boolean> {
    return this.call({ op: 'keepBible', bibleId, on });
  }

  /** A host's own window: a media blob from the server, not stored (`ReadDb.fetchMedia`). */
  fetchMedia(hash: string): Promise<MediaBytes | null> {
    return this.call({ op: 'fetchMedia', hash });
  }

  /** Syncs with the server now (the sync icon's click); answers with the status after it. */
  syncNow(): Promise<DbStatus> {
    return this.call({ op: 'syncNow' });
  }

  status(): Promise<DbStatus> {
    return this.call({ op: 'status' });
  }

  /**
   * Whether what this window wrote is safe across a reload (newBuild.ts): every call to the worker has answered, as
   * the page's worker ends when it leaves; and a database kept only in memory (a host window's, or a browser's
   * without OPFS) has pushed its changes. False if that is not so within `withinMs`.
   */
  async settled(withinMs = 5_000): Promise<boolean> {
    const until = Date.now() + withinMs;
    while (Date.now() < until) {
      if (this.waiting.size === 0) {
        const s = await this.status();
        if (this.waiting.size === 0 && (s.storage === 'opfs' || s.pending === 0)) return true;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }

  private get writing(): boolean {
    return [...this.waiting.values()].some((w) => WRITES.has(w.op));
  }

  /** Whether a change would go with the page now: the worker has not written it, or keeps it in memory and has not sent it. */
  get unsaved(): boolean {
    return this.writing || (!!this.last && this.last.storage !== 'opfs' && this.last.pending > 0);
  }

  /**
   * Whether every change is stored where it outlives the page (leaving.ts): in this device's file, or, with the
   * database only in memory, at the server. Unlike `settled` it waits for no read and no download, which may take long.
   */
  async saved(withinMs: number): Promise<boolean> {
    const until = Date.now() + withinMs;
    let asked = false;
    while (Date.now() < until) {
      if (!this.writing) {
        const s = await this.status();
        if (!this.writing && (s.storage === 'opfs' || s.pending === 0)) return true;
        // A sync that failed waits some seconds for its next try: now instead.
        if (!asked) void this.syncNow().catch(() => undefined);
        asked = true;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  }

  onChange(fn: (tables?: ReadonlySet<string>) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  onStatus(fn: (s: DbStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }
}
