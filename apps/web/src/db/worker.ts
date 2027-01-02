// The local database: wa-sqlite on OPFS (OPFSCoopSyncVFS) in a dedicated
// worker, since OPFS sync access handles exist only in workers. One file per
// account and organisation (D3). The sync client runs here too.
import { isOffline } from './offline.ts';
import SQLiteESMFactory from '@journeyapps/wa-sqlite/dist/wa-sqlite.mjs';
import wasmUrl from '@journeyapps/wa-sqlite/dist/wa-sqlite.wasm?url';
import * as SQLite from '@journeyapps/wa-sqlite';
import { OPFSCoopSyncVFS } from '@journeyapps/wa-sqlite/src/examples/OPFSCoopSyncVFS.js';
import { importedBibleId, MutationError, recordMediaBlobSql, sha256HexBytes, sniffMedia, verseCount, type MutatorName } from '@gp/core';
import {
  authHeaders,
  BibleTextUploads,
  chainBeforePush,
  httpTransport,
  MediaUploads,
  Patience,
  socketProtocols,
  storeBibleText,
  DEFAULT_MEDIA_POLICY,
  dropBible,
  fetchBibleText,
  keepBible,
  setBibleKept,
  setPinned,
  syncBibleTexts,
  syncMedia,
  SongSearch,
  SyncClient,
  type ClientSqlite,
  type MediaPolicy,
  storageReport,
} from '@gp/sync/client';
import { keepVideos } from './videoFiles.ts';
import { fetchedBibleText } from './fetchedBibles.ts';
import { waSqliteConnection } from '@gp/sync/wa-sqlite-api';
import { Core, importBibleZip } from '@gp/core/core';
import type { BibleImportResult, DbCall, DbMessage, DbStatus, Session } from './protocol.ts';
import { dbFileName, serveReads, shareChannelName, type MediaBytes } from './share.ts';
import { mediaAdds } from './mediaAdds.ts';
import { letGoWhileAway, setAway } from './letGo.ts';
import { socketUrl } from '../server.ts';
import { upload } from './upload.ts';

let client: SyncClient | undefined;
let session: Session | undefined;
/** The server's origin, from the page (server.ts): a worker has no storage of its own to read it from. */
let server = location.origin;
let storage = '';
let songSearch: SongSearch | undefined;
/** Tells this window's page and the other windows that the database changed: `tables` are those written, or every one when not given. */
let notifyChanged: (tables?: Iterable<string>) => void = () => {};

/** The tables of the device's own a Bible download, keep or drop writes. */
const BIBLE_TABLES = ['bible_texts', 'bible_blobs', 'kept_bibles'];

const post = (m: DbMessage) => self.postMessage(m);
/** Background work that failed: the network tries again later (`isOffline`); anything else goes to the page to report. */
const offlineOr = (e: unknown) => {
  if (!isOffline(e)) post({ type: 'error', message: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
};

/** A new database in memory, beside this worker's own (fetchedBibles.ts); there once `openDb` has run. */
let openMemory: () => Promise<ClientSqlite> = () => Promise.reject(new Error('no database yet'));

async function openDb(file: string, s: Session): Promise<ClientSqlite> {
  const module = await SQLiteESMFactory({ locateFile: () => wasmUrl });
  const sqlite3 = SQLite.Factory(module);
  openMemory = async () => waSqliteConnection(sqlite3, await sqlite3.open_v2(':memory:'));
  if (s.hostWindow) {
    // The server beside it holds everything: a copy on disk would be the same data twice.
    storage = 'host';
    return openMemory();
  }
  try {
    if (s.storage === 'memory') throw new Error('?storage=memory');
    // OPFS needs a secure context (https or localhost) and is missing in Safari's private browsing.
    if (!self.isSecureContext) throw new Error('not a secure context');
    await navigator.storage.getDirectory();
    const opfs = await OPFSCoopSyncVFS.create('opfs', module);
    letGoWhileAway(opfs);
    sqlite3.vfs_register(opfs, true);
    storage = 'opfs';
    return waSqliteConnection(sqlite3, await sqlite3.open_v2(file));
  } catch (e) {
    storage = `memory (${e instanceof Error ? e.message : String(e)})`;
    return openMemory();
  }
}

/** A view of the core (`SyncClient.view`); a Bible text this device does not keep is read where it is fetched to (fetchedBibles.ts). */
async function view(name: string, args: unknown): Promise<unknown> {
  const answer = await client!.view(name, args);
  if (name !== 'bibleView' || answer !== null) return answer;
  const rows = await fetchedBibleText((args as { hash: string }).hash, (hash) => fetchBibleText(client!, downloadBibleText, hash), openMemory);
  return rows && new Core().view('bibleView', args, rows);
}

/** How long this device waits for a server gone quiet (SYNC-R54): one for every request, so "Synka nu" hurries whichever is stuck. */
const patience = new Patience();

/** The demo has no server (docs/demo.md): nothing is fetched from one or sent to one, as if offline. */
const toServer: typeof fetch = (input, init) => (session?.demo ? Promise.reject(new TypeError('the demo has no server')) : patience.fetch(input, init));

/** Asks for a sync, coalesced with the one running; the demo never syncs, and its changes stay only here. */
const requestSync = (o?: { now: boolean }): Promise<void> => (session?.demo ? Promise.resolve() : client!.requestSync(o));

async function status(): Promise<DbStatus> {
  // The demo is as a device with nothing left to sync: no cloud, no "offline", no changes waiting.
  if (session?.demo) return { storage, connected: true, unreachable: false, syncing: false, failedRuns: 0, fault: null, failing: false, pending: 0, updateRequired: false, authError: null, rejected: [] };
  return {
    storage,
    connected: client?.connected ?? false,
    unreachable: client?.unreachable ?? false,
    syncing: client?.busy ?? false, // read before the await below, so the report is of this moment
    failedRuns: client?.failedRuns ?? 0,
    fault: client?.fault ?? null,
    failing: client?.failing ?? false,
    pending: client ? (await client.pending()).length : 0,
    updateRequired: client?.updateRequired ?? false,
    authError: client?.authError ?? null,
    rejected: client ? [...client.rejected] : [],
  };
}

async function reportStatus() {
  post({ type: 'status', status: await status() });
}


// ------------------------------------------------------------ Bible texts (docs/bibles-and-themes.md, "Bibles") and media blobs ("Media")

/** Imports, downloads and clean-ups of stored texts and blobs run one at a time. */
let bibleWork: Promise<unknown> = Promise.resolve();
function serialStore<T>(fn: () => Promise<T>): Promise<T> {
  const run = bibleWork.then(fn, fn);
  bibleWork = run.catch(() => undefined);
  return run;
}

const credentials = () => authHeaders({ token: session!.token, device: session!.device });

/** PUTs a file a queued change needs; the answer's status. The demo never syncs, so never comes here. */
const sendFile = (path: string, type: string, body: BlobPart) => upload(patience, server + path, { 'content-type': type, ...credentials() }, new Blob([body]));

/** Uploads the text of each queued import before the import is pushed, so imports work offline. */
const uploads = new BibleTextUploads((hash, json) => sendFile(`/api/bibles/${hash}`, 'application/json', json));

/** Uploads the blobs of each queued `addImage` before it is pushed, so a picture can be added offline. */
const mediaUploads = new MediaUploads((hash, bytes) => sendFile(`/api/media/${hash}`, 'application/octet-stream', bytes as BlobPart));

/** The presentation this window presents: its files are fetched at once. */
let presenting: string | null = null;
/** "Spara kommande presentationer offline" on this device. */
let keepComing = false;

/** The most bytes of files nothing wants now this device keeps (the cache; MEDIA-R14), as the page sets it. */
let budget: number = DEFAULT_MEDIA_POLICY.budget;

/** Which files this device fetches and keeps now (docs/media-and-files.md, "Which files a device keeps"). */
function mediaPolicy(): MediaPolicy {
  return {
    ...DEFAULT_MEDIA_POLICY,
    presenting,
    keepComing,
    budget,
    // Only a device that keeps its data keeps presentations offline: in memory they would be lost at the next reload.
    persistent: storage === 'opfs',
    today: new Date().toLocaleDateString('sv-SE'), // YYYY-MM-DD, this device's own calendar day
    // A host's own window fetches nothing and keeps only what waits to be uploaded: it shows the server's files (`fetchMedia`).
    ...(session!.hostWindow ? { fetch: false, budget: 0 } : {}),
  };
}

async function downloadBlob(hash: string): Promise<Uint8Array | null> {
  const res = await toServer(`${server}/api/media/${hash}`, { headers: credentials() });
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}

/** A video from `offset` on (HTTP Range), to keep it whole here. */
const getVideo = (hash: string, offset: number) => toServer(`${server}/api/media/${hash}`, { headers: { ...credentials(), ...(offset ? { range: `bytes=${offset}-` } : {}) } });

/**
 * "Rensa cache": drops every file nothing wants now, blobs and videos, at once. Never a thumbnail, a file
 * waiting to be uploaded, or one the presentation shown now or one kept offline needs.
 */
async function clearCache(): Promise<void> {
  if (session?.demo) return; // the demo's files are its only copies
  await serialStore(async () => {
    const r = await syncMedia(client!, async () => null, Date.now(), { ...mediaPolicy(), budget: 0 });
    blobCache = r.cache;
    notifyChanged(['media_blobs']);
  });
  // After the run under way, and any it asked for.
  for (let run: Promise<void> | null = videoRun; run; run = videoRun) await run;
  if (storage === 'opfs' && !session?.hostWindow) await keepVideos(client!, mediaPolicy(), 0, getVideo, () => notifyChanged(['video_files']), Date.now, false).catch(() => undefined);
  notifyChanged(['video_files']);
}

/** The bytes of the blobs' cache after the last clean-up: the videos' cache gets what is left of the budget. */
let blobCache = 0;

/** The tables of songs' words and their labels: none names a Bible text or a file (song_materials does, so is not one). */
const TEXT_TABLES = new Set(['songs', 'song_parts', 'song_part_translations', 'song_arrangements', 'song_versions', 'labels', 'ccli_entries']);
/** Whether a change wrote only those; one that does not say what it wrote may have written anything. */
const onlyText = (tables: ReadonlySet<string> | undefined) => !!tables && tables.size > 0 && [...tables].every((t) => TEXT_TABLES.has(t));

let mediaSyncQueued = false;
/** Fetches the blobs of pictures this device lacks (thumbnails first) and drops unused ones; coalesced. Then the videos kept offline. */
function syncMediaBlobs() {
  // The demo's files are only here: none may be dropped as cache, and none can be fetched.
  if (mediaSyncQueued || session?.demo) return;
  mediaSyncQueued = true;
  void serialStore(async () => {
    mediaSyncQueued = false;
    const r = await syncMedia(client!, downloadBlob, Date.now(), mediaPolicy());
    blobCache = r.cache;
    if (r.downloaded.length || r.removed) notifyChanged(['media_blobs']);
  })
    .catch(offlineOr) // offline: the next change or poll tries again
    .finally(syncVideoFiles);
}

let videoRun: Promise<void> | null = null;
let videoAgain = false;
/**
 * Fetches the whole videos of the presentations kept offline here and drops the ones nothing keeps; one run
 * at a time, outside the imports' queue, as a video takes long. A run asked for meanwhile follows it.
 */
function syncVideoFiles() {
  if (storage !== 'opfs' || session?.hostWindow) return;
  if (videoRun) {
    videoAgain = true;
    return;
  }
  videoRun = keepVideos(
    client!,
    mediaPolicy(),
    Math.max(0, budget - blobCache),
    getVideo,
    () => notifyChanged(['video_files']),
  )
    .then(() => undefined)
    .catch(offlineOr) // offline: the next change or poll goes on from where this stopped
    .finally(() => {
      videoRun = null;
      if (videoAgain) {
        videoAgain = false;
        syncVideoFiles();
      }
    });
}

/**
 * A song's file when it is opened: this device's copy, else the server's, checked against its hash and kept here
 * as cache (the budget lets it go when nothing wants it). A host's own window keeps none: the server's, as it is.
 */
async function openMedia(hash: string): Promise<MediaBytes | null> {
  if (session?.hostWindow) return fetchMediaHere(hash);
  const [r] = await client!.query('SELECT content_type, bytes FROM media_blobs WHERE hash = ? AND bytes IS NOT NULL', [hash]);
  if (r) return { contentType: String(r.content_type), bytes: new Uint8Array(r.bytes as ArrayLike<number>) };
  let bytes: Uint8Array | null = null;
  try {
    bytes = await downloadBlob(hash);
  } catch {
    return null;
  }
  const type = bytes && (await sha256HexBytes(bytes)) === hash ? (sniffMedia(bytes)?.type ?? null) : null;
  if (!bytes || !type) return null;
  // Kept as cache afterwards, in line with the other stored blobs, but answered now: behind a whole media sync in the
  // queue, a preview said "hämtas" with its bytes already here (the review, 2026-11-09).
  void serialStore(() => client!.localWrite([recordMediaBlobSql(hash, type, bytes.length, bytes, Date.now())])).catch(() => undefined);
  return { contentType: type, bytes };
}

const adds = mediaAdds({ client: () => client!, serialStore, added: () => void requestSync().then(reportStatus) });

let bibleSyncQueued = false;
/**
 * Queues again an import the server refused for lack of its text, fetches
 * the texts of translations this device lacks and drops unused ones; coalesced.
 */
function syncBibles() {
  if (bibleSyncQueued || session?.demo) return; // as syncMediaBlobs: the demo's texts are only here
  bibleSyncQueued = true;
  void serialStore(async () => {
    bibleSyncQueued = false;
    if (await uploads.retryRefused(client!)) void requestSync().then(reportStatus);
    const r = await syncBibleTexts(client!, downloadBibleText, 'chosen');
    if (r.downloaded.length || r.removed) notifyChanged(BIBLE_TABLES);
  }).catch(offlineOr); // offline: the next change or poll tries again
}

/** A host's own window: a media blob from the server beside it, not stored; null elsewhere, or if the server has none. */
async function fetchMediaHere(hash: string): Promise<MediaBytes | null> {
  if (!session?.hostWindow) return null;
  try {
    const res = await toServer(`${server}/api/media/${hash}`, { headers: credentials() });
    return res.ok ? { contentType: res.headers.get('content-type') ?? 'application/octet-stream', bytes: new Uint8Array(await res.arrayBuffer()) } : null;
  } catch {
    return null;
  }
}

async function downloadBibleText(hash: string): Promise<string | null> {
  const res = await toServer(`${server}/api/bibles/${hash}`, { headers: credentials() });
  return res.ok ? res.text() : null;
}

/** "Gör tillgänglig offline" or "Ta bort den nedladdade kopian", in turn with imports and the other downloads. */
function keepBibleHere(id: string, on: boolean): Promise<boolean> {
  return serialStore(async () => {
    if (session!.hostWindow) return true; // the host's server keeps every text
    const ok = on ? await keepBible(client!, id, downloadBibleText) : (await dropBible(client!, id, downloadBibleText), true);
    notifyChanged(BIBLE_TABLES);
    return ok;
  });
}

/**
 * Reads the zip, keeps its text here and records the translation, online or
 * not. The text is uploaded before the import is pushed (`uploads`).
 */
function importBible(data: Uint8Array): Promise<BibleImportResult> {
  return serialStore(async () => {
    const bible = importBibleZip(data);
    const { hash } = await storeBibleText(client!, bible.books);
    const id = importedBibleId({ abbreviation: bible.abbreviation, contentHash: hash });
    const replaced = (await client!.query('SELECT 1 FROM bibles WHERE id = ?', [id])).length > 0;
    // Imported here, so kept here: its text stays once the import has been uploaded.
    await setBibleKept(client!, id, true);
    await client!.mutate('importBible', { name: bible.name, abbreviation: bible.abbreviation, language: bible.language, contentHash: hash });
    await requestSync();
    void reportStatus();
    const queued = !session!.demo && (await client!.pending()).some((m) => m.name === 'importBible' && JSON.parse(m.args).contentHash === hash);
    return { name: bible.name, abbreviation: bible.abbreviation, verses: verseCount(bible.books), replaced, queued };
  });
}

async function handle(call: DbCall): Promise<unknown> {
  switch (call.op) {
    case 'open': {
      if (client) return client.id;
      server = call.server;
      const s = call.session;
      session = s;
      const sqlite = await openDb(dbFileName(s), s);
      const c = await SyncClient.open(sqlite, {
        // The demo's never posts, as it never syncs; should it, the answer is a network failure's.
        transport: s.demo ? { post: () => Promise.reject(new TypeError('the demo has no server')) } : httpTransport({ baseUrl: server, token: s.token, device: s.device, patience }),
        ctx: { userId: s.userId, role: s.role },
        core: new Core(),
        beforePush: chainBeforePush(uploads.beforePush, mediaUploads.beforePush),
        // After the sync on a connection and on each poll: any text or file a failed download left out.
        onMedia: () => {
          syncBibles();
          syncMediaBlobs();
        },
      });
      client = c;
      const search = (songSearch = new SongSearch(c, call.locale));
      // Other windows of this machine read through this worker (the output), or
      // share the OPFS file (a second operator window): tell them about changes.
      const share = serveReads(
        new BroadcastChannel(shareChannelName(s)),
        (sql, params) => c.query(sql, params),
        (tables) => {
          search.forget(); // that window wrote the same file, which this client does not hear of
          post({ type: 'changed', ...(tables ? { tables } : {}) });
        },
        fetchMediaHere,
        view,
      );
      notifyChanged = (tables) => {
        const list = tables && [...tables];
        post({ type: 'changed', ...(list ? { tables: list } : {}) });
        share.changed(list);
      };
      c.onStatus(() => void reportStatus());
      c.onChange((tables) => {
        notifyChanged(tables);
        // The plans of the texts and files to fetch or drop read none of a song's words: a change to only those (a part
        // typed in, a new song's draft) starts neither, which held the database for a third of a second after each
        // (Lars, 2026-11-25: Skapa waited on two of them).
        if (!onlyText(tables)) {
          syncBibles();
          syncMediaBlobs();
        }
        void reportStatus();
      });
      // In memory, the database is empty until it is pulled: the window opens on the data, not on empty pages
      // (a song's page that finds no song goes back to the list). The server is on this machine.
      if (s.hostWindow) await c.requestSync();
      // The poke socket, its reconnects and the backstop poll, as the core's sync driver says (SYNC-R43); none in the demo.
      if (!s.demo) void c.start({ url: socketUrl('/api/sync/poke', server), protocols: socketProtocols({ token: s.token, device: s.device }) });
      syncBibles();
      syncMediaBlobs();
      return c.id;
    }
    case 'mutate':
      await client!.mutate(call.name as MutatorName, call.args as never);
      void requestSync().then(reportStatus);
      return;
    case 'query':
      return client!.query(call.sql, call.params);
    case 'view':
      return view(call.name, call.args);
    case 'searchSongs':
      return songSearch!.search(call.query);
    case 'status':
      return status();
    case 'syncNow':
      await requestSync({ now: true });
      syncBibles();
      syncMediaBlobs();
      return status();
    case 'importBible':
      return importBible(call.data);
    case 'addImage':
      return adds.addImage(call.image);
    case 'editImage':
      return adds.editImage(call.image);
    case 'keepPicture':
      return adds.keepPicture(call.image);
    case 'addAudio':
      return adds.addAudio(call.audio);
    case 'addSongFile':
      return adds.addSongFile(call.file);
    case 'openMedia':
      return openMedia(call.hash);
    case 'addSlides':
      return adds.addSlides(call.slides);
    case 'addVideo':
      return adds.addVideo(call.video);
    case 'present':
      presenting = call.presentationId;
      syncMediaBlobs();
      return;
    case 'keepComing':
      keepComing = call.on;
      syncMediaBlobs();
      return;
    case 'setBudget':
      budget = call.bytes;
      syncMediaBlobs();
      return;
    case 'storageReport':
      return { ...(await storageReport(client!, mediaPolicy())), budget };
    case 'clearCache':
      return clearCache();
    case 'keepBible':
      return keepBibleHere(call.bibleId, call.on);
    case 'fetchMedia':
      return fetchMediaHere(call.hash);
    case 'setPinned':
      await setPinned(client!, call.presentationId, call.on);
      notifyChanged(['pinned_presentations']);
      syncMediaBlobs();
      return;
  }
}

/** The calls being handled, so a page that leaves has every one finished before the worker ends. */
const inFlight = new Set<Promise<unknown>>();

self.addEventListener('message', async (e: MessageEvent<{ id: number; call: DbCall } | { close: true } | { away: boolean }>) => {
  if ('away' in e.data) {
    // Any read of a table takes the file; SELECT 1 alone would not.
    setAway(e.data.away, () => client?.query('SELECT count(*) FROM sqlite_master') ?? Promise.resolve());
    return;
  }
  if ('close' in e.data) {
    // The page leaves: after its last saves (sent before this), never before them; then the file is let go at once.
    await Promise.allSettled(inFlight);
    self.close();
    return;
  }
  const { id, call } = e.data;
  const work = handle(call);
  inFlight.add(work);
  try {
    post({ type: 'reply', id, ok: true, value: await work });
  } catch (err) {
    post({ type: 'reply', id, ok: false, error: err instanceof Error ? err.message : String(err), code: err instanceof MutationError ? err.code : undefined });
  } finally {
    inFlight.delete(work);
  }
});
