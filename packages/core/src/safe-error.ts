// What a log may say of an error (Lars, 2026-12-30: nothing sensitive leaks; docs/cloudflare.md, "Logs"). An error's own
// text may quote what it was given (a verse, an address, a code), so none of it is ever written: the words here are
// chosen from the tables in this file, by what the text looks like, and an error no table knows is `other` with the
// file and line it came from. The devices clean their reports with this before they send them, and the server cleans
// them again, as an older device sends the text as it was. A code missing here is added here, never copied.
import type { ClientErrorReport } from './client-errors.ts';
import { isStallCause } from './sync-stall.ts';

export interface SafeError {
  /** The error's kind: one of NAMES. */
  error: string;
  /** What went wrong: one of CODES, or a server's status after one of STATUS_CODE's words. */
  code: string;
  /** Where in the code, the innermost first: `file.js:line:column`, at most AT_MOST. */
  at: string[];
}

/** The kinds of error told apart; any other is `Error`. */
const NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'EvalError', 'URIError', 'AggregateError', 'SqliteError', 'SQLiteError', 'RuntimeError',
  'AbortError', 'TimeoutError', 'NetworkError', 'QuotaExceededError', 'NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError',
  'InvalidStateError', 'InvalidAccessError', 'SecurityError', 'DataCloneError', 'EncodingError', 'OperationError', 'NoModificationAllowedError',
]);

/** The codes a log may hold, beside STATUS_CODE's: the faults told by their text (TEXTS), and the app's own refusals. */
const CODES = new Set([
  // Faults (TEXTS, NAMED and COMPUTER below).
  'null-property', 'not-a-function', 'not-defined', 'invalid-json', 'network', 'timeout', 'aborted', 'quota', 'disk-full', 'stack-overflow', 'platform-error', 'object-reset',
  'sqlite-constraint', 'sqlite-missing-table', 'sqlite-missing-column', 'sqlite-busy', 'sqlite-corrupt', 'other',
  // An import's video that this device could not decode (apps/web/src/media/video.ts).
  'video-frame-not-decoded', 'video-not-decoded',
  // The refusals (every `MutationError` of the core and the server; packages/architecture holds this to them).
  'bible-text-missing', 'code-taken', 'compression', 'fetch-failed', 'forbidden', 'invalid', 'invalid-args', 'invalid-image', 'invalid-order', 'invalid-rows', 'invalid-theme', 'invalid-url',
  'label-exists', 'limit', 'media-disabled', 'media-missing', 'newer-change', 'no-files', 'no-verses', 'not-a-song', 'not-found', 'not-in-trash', 'not-open', 'not-prepared', 'not-sheet', 'not-zip',
  'part-gone', 'presentation-missing', 'probe-failure', 'schema-too-new', 'schema-too-old', 'theme-not-found', 'too-large', 'too-many', 'unknown-command', 'unknown-mutator', 'unknown-version', 'unknown-view', 'unresolved',
]);

/** Another service's answer by its status alone: the mail's (`mail-422`), Google's token endpoint and keys. */
const STATUS_CODE = /^(?:mail|token|jwks)-[1-5]\d\d$/;

/** What an error's text looks like, in the words of V8, SpiderMonkey, JavaScriptCore, SQLite and Workers. The first that fits. */
const TEXTS: readonly [RegExp, string][] = [
  [/UNIQUE constraint|constraint failed|SQLITE_CONSTRAINT/i, 'sqlite-constraint'],
  [/no such table/i, 'sqlite-missing-table'],
  [/no such column|has no column named/i, 'sqlite-missing-column'],
  [/database is locked|SQLITE_BUSY/i, 'sqlite-busy'],
  [/file is not a database|disk image is malformed|SQLITE_(?:CORRUPT|NOTADB)/i, 'sqlite-corrupt'],
  [/database or disk is full|ENOSPC|SQLITE_FULL/i, 'disk-full'],
  [/object to be reset|Durable Object.*(?:reset|updated)|code was updated/i, 'object-reset'],
  [/^internal error; reference/i, 'platform-error'],
  [/cannot (?:read|set) propert|cannot destructure|can't access property|(?:null|undefined) is not an object|\bis (?:null|undefined)$/i, 'null-property'],
  [/is not (?:a function|a constructor|iterable)|not a function/i, 'not-a-function'],
  [/is not defined|can't find variable/i, 'not-defined'],
  [/failed to fetch|fetch failed|load failed|networkerror|network (?:error|connection)/i, 'network'],
  [/JSON|unexpected (?:token|end of)/i, 'invalid-json'],
  [/quota/i, 'quota'],
  [/maximum call stack|too much recursion/i, 'stack-overflow'],
  [/timed? ?out/i, 'timeout'],
];

/** The kinds whose name says what went wrong, whatever their text. */
const NAMED: Record<string, string> = { AbortError: 'aborted', TimeoutError: 'timeout', NetworkError: 'network', QuotaExceededError: 'quota' };

/** The operating system's and SQLite's own codes (`error.code` on Node), by how they begin. */
const COMPUTER: readonly [RegExp, string][] = [
  [/^SQLITE_CONSTRAINT/, 'sqlite-constraint'],
  [/^SQLITE_BUSY/, 'sqlite-busy'],
  [/^SQLITE_(?:CORRUPT|NOTADB)/, 'sqlite-corrupt'],
  [/^(?:SQLITE_FULL|ENOSPC)/, 'disk-full'],
  [/^E(?:CONNREFUSED|CONNRESET|NOTFOUND|HOSTUNREACH|NETUNREACH|AI_AGAIN|PIPE)/, 'network'],
  [/^(?:ETIMEDOUT|UND_ERR_.*TIMEOUT)/, 'timeout'],
];

const known = (code: unknown): code is string => typeof code === 'string' && (CODES.has(code) || STATUS_CODE.test(code));

/** The code for an error named `name` that says `text`; `own`, the code it carries itself. */
function codeOf(name: string, text: string, own?: unknown): string {
  if (known(own)) return own;
  const computer = typeof own === 'string' && COMPUTER.find(([like]) => like.test(own));
  if (computer) return computer[1];
  const said = ends(text);
  // The text of a refusal is its code (`MutationError`), also after what passed it on: "database worker: not-found".
  const last = said.slice(said.lastIndexOf(': ') + 1).trim();
  if (known(last)) return last;
  return NAMED[name] ?? TEXTS.find(([like]) => like.test(said))?.[1] ?? 'other';
}

/** As much of a text's beginning and end as is looked at: what went wrong is said there, and a pattern may take long on a long text. */
const END = 500;
const ends = (text: string) => (text.length > 2 * END ? `${text.slice(0, END)}\n${text.slice(-END)}` : text);

/** The most lines of a stack a log keeps. */
const AT_MOST = 10;
/** A source file's name, with the line and column: nothing else of an address or a path is kept. */
const FILE = /^[\w$.-]{1,80}\.(?:[cm]?js|tsx?)$/;
const CLEANED = /^(?:other|[\w$.-]{1,80}\.(?:[cm]?js|tsx?)):\d+:\d+$/;
const PLACE = /^(.*?):(\d{1,7}):(\d{1,7})$/;
/** As much of a stack as is looked at: more than its AT_MOST lines take. */
const STACK_MOST = 10_000;

/**
 * The web app's built files, by the name before the hash Vite gives them (`index-Bx3f_91a.js`), held to the build by
 * apps/desktop/e2e/client-errors.spec.ts. A device's report names no other: the name of a file is a text too.
 */
const BUILT = new Set(['index', 'src', 'ids', 'worker', 'dist', 'encode', 'pdf', 'pdf.worker.min', 'preload-helper', 'rolldown-runtime', 'webp_enc', 'webp_enc_simd', 'demoContent']);
const REPORTED = /^(?:(.+?)(?:-[\w-]{8})?(\.m?js)|[^:]*):([1-9]\d{0,4}):(0|[1-9]\d{0,6})$/;
/** A place a device reported: a built file without its hash, as the report's version says which build it was, or `other`; none when its line or column is no file's. */
function builtPlace(place: string): string[] {
  const m = REPORTED.exec(place);
  return m ? [`${m[1] && BUILT.has(m[1]) ? m[1] + m[2] : 'other'}:${m[3]}:${m[4]}`] : [];
}

/**
 * The places in `stack`, without its functions' names and addresses. `text` is the error's own, which V8 writes first:
 * it is passed over, and a line after it counts only when it is written as a stack's line is.
 */
function placesIn(stack: string, text: string): string[] {
  const start = text ? stack.indexOf(text) : -1;
  // V8's header is "Name: text", or the text alone.
  const headed = start >= 0 && /^(?:[\w$. ]{1,80}: )?$/.test(stack.slice(0, Math.min(start, 100)));
  const lines = stack.slice(headed ? start + text.length : 0).slice(0, STACK_MOST).split('\n').filter((l) => l.trim());
  if (lines.length && lines.every((l) => CLEANED.test(l))) return lines.slice(0, AT_MOST);
  const v8 = lines.some((l) => /^\s+at /.test(l));
  return lines
    .flatMap((line) => {
      // "    at fn (https://host/index.js:1:2)", or in Safari and Firefox "fn@https://host/index.js:1:2".
      const where = v8 ? /^\s+at (?:.*\()?([^()]+)\)?$/.exec(line)?.[1] : /^(?:[^@]*@)?([a-z-]+:\/\/.+)$/.exec(line)?.[1];
      const place = where && PLACE.exec(where);
      if (!place) return [];
      const file = place[1]!.replace(/[?#].*$/, '').split(/[/\\]/).at(-1)!;
      return FILE.test(file) ? [`${file}:${place[2]}:${place[3]}`] : [];
    })
    .slice(0, AT_MOST);
}

/** What a log may say of `e`, whatever was thrown. Never throws itself. */
export function safeError(e: unknown): SafeError {
  try {
    const own = e && typeof e === 'object' ? (e as { name?: unknown; message?: unknown; stack?: unknown; code?: unknown }) : null;
    const name = typeof own?.name === 'string' && NAMES.has(own.name) ? own.name : 'Error';
    const text = own ? (typeof own.message === 'string' ? own.message : '') : String(e);
    return { error: name, code: codeOf(name, text, own?.code), at: typeof own?.stack === 'string' ? placesIn(own.stack, text) : [] };
  } catch {
    return { error: 'Error', code: 'other', at: [] };
  }
}

/** A report's message and stack from what `safeError` said, as the wire has them. */
export const reportText = (e: SafeError): Pick<ClientErrorReport, 'message' | 'stack'> => ({ message: `${e.error}: ${e.code}`, stack: e.at.length ? e.at.join('\n') : null });

/**
 * A device's report as a log may hold it: its message, stack and page cleaned as `safeError` and `safePath` do, its
 * files only the build's, its version only as the build writes one (seven characters of a commit), and its age to the
 * second. Whatever a device sends, no text of its own is left. The same again when it was cleaned already.
 */
export function safeReport(r: ClientErrorReport): ClientErrorReport {
  const named = /^([A-Za-z]+): /.exec(r.message);
  const name = named && NAMES.has(named[1]!) ? named[1]! : 'Error';
  const text = named ? r.message.slice(named[0].length) : r.message;
  const stall = r.kind !== undefined && r.kind !== 'error' ? r.kind : null;
  const cause = r.message.slice(r.message.lastIndexOf(' ') + 1);
  // Each field by name, so one added to the report is not logged until it is written here.
  return {
    ...(stall
      ? { kind: stall, message: `${stall}: ${isStallCause(cause) ? cause : 'other'}`, stack: null }
      : reportText({ error: name, code: codeOf(name, text), at: placesIn(r.stack ?? '', text).flatMap(builtPlace) })),
    where: safePath(r.where),
    version: r.version && /^[0-9a-f]{7}$/.test(r.version) ? r.version : null,
    ...(r.numbers && { numbers: r.numbers }),
    ...(r.ageMs !== undefined && { ageMs: Math.round(r.ageMs / 1000) * 1000 }),
  };
}

/** The words of the pages' addresses (`parseRoute` in apps/web/src/ui/router.ts, whose test holds this to it). */
const PAGE_WORDS = new Set([
  'admin', 'songs', 'history', 'materials', 'arrangements', 'translations', 'users', 'devices', 'bibles', 'images', 'audios', 'videos', 'overlays', 'custom-slides', 'templates', 'labels', 'rooms',
  'calendars', 'ccli-report', 'organizations', 'reports', 'themes', 'displays', 'public-outputs', 'settings', 'about', 'trash', 'presentations', 'live', 'calendar', 'people', 'invite',
  'confirm-email', 'signed-in', 'oauth', 'authorize', 'signin', 'output', 'watch', 'kiosk', 'kiosks', 'add', 'display', 'logins', 'account', 'calendar-links', 'mcp-keys', 'storage', 'my-reports',
  'new-features',
]);

/**
 * `path` with every part `words` does not hold as `*`: an id, a code and anything mistyped. Without its query and
 * fragment. What follows `/watch` and `/kiosk` is always a code or an id, whatever it spells.
 */
export function safePath(path: string, words: ReadonlySet<string> = PAGE_WORDS): string {
  const parts = path.replace(/[?#].*$/s, '').split('/').filter(Boolean).slice(0, 8);
  return `/${parts.map((p, i) => (words.has(p) && !(i === 1 && (parts[0] === 'watch' || parts[0] === 'kiosk')) ? p : '*')).join('/')}`;
}

/** The browsers told apart, the more particular first: Chrome's name is in most of the others' too. */
const BROWSERS: readonly [RegExp, string][] = [
  [/Electron\/(\d{1,3})/, 'Electron'],
  [/Edg(?:e|A|iOS)?\/(\d{1,3})/, 'Edge'],
  [/OPR\/(\d{1,3})/, 'Opera'],
  [/SamsungBrowser\/(\d{1,3})/, 'Samsung'],
  [/(?:Firefox|FxiOS)\/(\d{1,3})/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d{1,3})/, 'Chrome'],
  [/Version\/(\d{1,3})\S* .*Safari\//, 'Safari'],
  [/AppleWebKit\/(\d{1,3})/, 'WebKit'],
];
const SYSTEMS: readonly [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

/** A browser as a log says it: its name, its version's first number and the system ("Safari 27 iOS"); `other` for one not known. */
export function safeBrowser(userAgent: string | undefined): string {
  const ua = (userAgent ?? '').slice(0, END);
  for (const [like, name] of BROWSERS) {
    const m = like.exec(ua);
    if (m) return [name, m[1], SYSTEMS.find(([s]) => s.test(ua))?.[1]].filter(Boolean).join(' ');
  }
  return 'other';
}
