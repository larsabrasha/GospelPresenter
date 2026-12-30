// What a log may say of an error (safe-error.ts): fixed words, never a part of the error's own text. The texts here
// are what V8, Safari, Firefox, SQLite and Workers write, with made-up markers where they quote what they were given.
import { describe, expect, it } from 'vitest';
import { clientErrorReportSchema, MutationError, safeBrowser, safeError, safePath, safeReport, type ClientErrorReport } from '../src/index.ts';

const VERSE = 'Markörvers om nåd';
const EMAIL = 'markor@example.org';

/** An error as a browser gives it: its name, text and stack. */
const thrown = (name: string, message: string, stack = '') => Object.assign(new Error(message), { name, stack });

const report = (over: Partial<ClientErrorReport>): ClientErrorReport => ({ message: 'Error: x', stack: null, where: '/', version: null, ...over });

describe('the code an error gets', () => {
  it.each([
    ['TypeError', "Cannot read properties of undefined (reading 'id')", 'null-property'],
    ['TypeError', "undefined is not an object (evaluating 'a.b')", 'null-property'],
    ['TypeError', 'can\'t access property "id", song is undefined', 'null-property'],
    ['TypeError', 'song is null', 'null-property'],
    ['TypeError', 'x.map is not a function', 'not-a-function'],
    ['ReferenceError', 'x is not defined', 'not-defined'],
    ['ReferenceError', "Can't find variable: x", 'not-defined'],
    ['SyntaxError', `Unexpected token 'M', "${VERSE}" is not valid JSON`, 'invalid-json'],
    ['SyntaxError', 'JSON Parse error: Unexpected identifier "x"', 'invalid-json'],
    ['TypeError', 'Failed to fetch', 'network'],
    ['TypeError', 'Load failed', 'network'],
    ['TypeError', 'NetworkError when attempting to fetch resource.', 'network'],
    ['TimeoutError', 'The operation was aborted due to timeout', 'timeout'],
    ['AbortError', 'signal is aborted without reason', 'aborted'],
    ['QuotaExceededError', 'The quota has been exceeded.', 'quota'],
    ['Error', 'UNIQUE constraint failed: users.email', 'sqlite-constraint'],
    ['Error', 'no such table: songs', 'sqlite-missing-table'],
    ['Error', 'no such column: draft', 'sqlite-missing-column'],
    ['Error', 'database is locked', 'sqlite-busy'],
    ['Error', 'file is not a database', 'sqlite-corrupt'],
    ['Error', 'Durable Object reset because its code was updated.', 'object-reset'],
    ['Error', 'internal error; reference = 0123456789', 'platform-error'],
    ['RangeError', 'Maximum call stack size exceeded', 'stack-overflow'],
    ['Error', `${VERSE}: ${EMAIL}`, 'other'],
  ])('%s "%s" is %s', (name, message, code) => {
    expect(safeError(thrown(name, message))).toEqual({ error: name, code, at: [] });
  });

  it('is a refusal\'s own', () => {
    expect(safeError(new MutationError('schema-too-new', `schema of ${VERSE}`)).code).toBe('schema-too-new');
  });

  it('is a refusal\'s own after what passed it on as text', () => {
    expect(safeError(new Error('database worker: media-missing')).code).toBe('media-missing');
  });

  it('is a service\'s status, when it answered with one', () => {
    expect(safeError(new MutationError('mail-422', EMAIL)).code).toBe('mail-422');
  });

  it('is never a code no table holds', () => {
    expect(safeError(new MutationError('markor-markorsson', EMAIL)).code).toBe('other');
  });

  it('is found in a long text\'s beginning and end', () => {
    const long = 'x'.repeat(5_000);

    expect([safeError(new Error(`no such table: ${long}`)).code, safeError(new Error(`${long}: database is locked`)).code]).toEqual(['sqlite-missing-table', 'sqlite-busy']);
  });

  it.each([
    ['text', () => safeError(new Error('Durable Object '.repeat(20_000)))],
    ['stack', () => safeError(thrown('Error', 'x', `Error: x\n    at ${'(a '.repeat(100_000)}`))],
    ['browser', () => safeBrowser('Version/1 '.repeat(20_000))],
  ])('takes no time on a long %s', (_, clean) => {
    const from = Date.now();

    clean();

    expect(Date.now() - from).toBeLessThan(250);
  });

  it('tells the computer\'s own code', () => {
    expect(safeError(Object.assign(new Error('x'), { code: 'SQLITE_CONSTRAINT_UNIQUE' })).code).toBe('sqlite-constraint');
  });
});

describe('an error a log is given', () => {
  it('has only a name the table holds', () => {
    expect(safeError(thrown('MarkörsonError', 'x')).error).toBe('Error');
  });

  it.each([[VERSE], [undefined], [null], [{ message: 7 }], [{ toString: (): string => EMAIL }]])('is told whatever was thrown: %s', (what) => {
    expect(safeError(what)).toEqual({ error: 'Error', code: 'other', at: [] });
  });

  it('is told also when reading it throws', () => {
    const hostile = {
      get name(): string {
        throw new Error(EMAIL);
      },
    };

    expect(safeError(hostile)).toEqual({ error: 'Error', code: 'other', at: [] });
  });
});

describe('where an error happened', () => {
  it.each([
    ['V8', 'TypeError: x\n    at Songs (https://app.example.org/assets/index-B1x_.js:12:345)\n    at async https://app.example.org/assets/worker-C2.js:6:7\n    at new Foo (node:internal/x:1:2)', ['index-B1x_.js:12:345', 'worker-C2.js:6:7']],
    ['Safari and Firefox', 'songs@https://app.example.org/assets/index-B1x_.js:12:345\n@https://app.example.org/assets/worker-C2.js:6:7\n[native code]', ['index-B1x_.js:12:345', 'worker-C2.js:6:7']],
    ['Node on Windows', 'Error: x\n    at run (C:\\Users\\Markör\\app\\main.mjs:3:4)', ['main.mjs:3:4']],
    ['the dev server', 'Error: x\n    at run (http://localhost:5173/src/Shell.tsx?t=1234:3:4)', ['Shell.tsx:3:4']],
    ['a page whose address is a code', 'Error: x\n    at https://app.example.org/watch/markorkod:3:4', []],
  ])('is the file, line and column alone (%s)', (_, stack, at) => {
    expect(safeError(thrown('Error', 'x', stack)).at).toEqual(at);
  });

  it('is at most ten places', () => {
    const stack = `Error: x\n${'    at f (https://h/a.js:1:2)\n'.repeat(30)}`;

    expect(safeError(thrown('Error', 'x', stack)).at).toHaveLength(10);
  });

  it('is not read out of the error\'s own text', () => {
    const text = `x\n    at ${VERSE.replaceAll(' ', '')} (markor.js:1:2)`;

    expect(safeError(thrown('Error', text, `Error: ${text}\n    at f (https://h/a.js:3:4)`)).at).toEqual(['a.js:3:4']);
  });
});

describe('a device\'s report', () => {
  it('from an older version loses its text, its page\'s ids and codes, and a version that is no commit', () => {
    const old = report({ message: `SyntaxError: "${VERSE}" is not valid JSON`, stack: `SyntaxError: "${VERSE}" is not valid JSON\n    at p (https://h/index-Bx3f_91a.js:1:2)`, where: '/watch/markorkod', version: EMAIL });

    expect(safeReport(old)).toEqual({ message: 'SyntaxError: invalid-json', stack: 'index.js:1:2', where: '/watch/*', version: null });
  });

  it.each([
    ['index-Bx3f_91a.js:46:1403237', 'index.js:46:1403237'],
    ['pdf.worker.min-CIqJB0yW.mjs:1:2', 'pdf.worker.min.mjs:1:2'],
    ['preload-helper-DdBB-4Xk.js:1:0', 'preload-helper.js:1:0'],
    ['index.js:1:2', 'index.js:1:2'],
    ['MarkusMarkorsson.js:1:2', 'other:1:2'],
    ['markor-Bx3f_91a.js:1:2', 'other:1:2'],
    ['index-070000000000.js:1:2', 'other:1:2'],
    ['Songs.tsx:12:3', 'other:12:3'],
    ['other:12:3', 'other:12:3'],
    ['index.js:0700000:12', null],
    ['index.js:700000:12', null],
    ['index.js:12:0700000', null],
  ])('names only the build\'s own files, without their hash, at lines a file has: %s is %s', (place, said) => {
    expect(safeReport(report({ stack: place })).stack).toBe(said);
  });

  it.each([['0700000000'], ['f88d45a1'], ['f88d45'], ['0123456789abcdef0123456789abcdef01234567']])('loses a version that is not a commit as the build writes one: %s', (version) => {
    expect(safeReport(report({ version })).version).toBeNull();
  });

  it('tells its age to the second', () => {
    expect(safeReport(report({ ageMs: 70_012_345 })).ageMs).toBe(70_012_000);
  });

  it.each(['minutes', 'pending', 'mediaError', 'readyState', 'networkState', 'width', 'height', 'seconds', 'mb'])('is taken without a number of %s larger than there can be, or no whole one', (name) => {
    const numbers = (n: number) => clientErrorReportSchema.parse({ ...report({}), numbers: { [name]: n } }).numbers;

    expect([numbers(700_000_000), numbers(1.5), numbers(2)]).toEqual([{}, {}, { [name]: 2 }]);
  });

  it('is the same when it is cleaned again', () => {
    const once = safeReport(report({ message: "TypeError: Cannot read properties of null (reading 'x')", stack: 'TypeError: …\n    at p (https://h/a.js:1:2)\n    at q (https://h/b.js:3:4)', where: '/admin/songs/S1', version: 'f88d45a', numbers: { mb: 3 } }));

    expect(safeReport(once)).toEqual(once);
  });

  it('that the sync stands still keeps its cause, its numbers and its age, and is the same cleaned again', () => {
    const stalled = report({ kind: 'sync-stalled', message: 'sync-stalled: offline', stack: null, where: '/', version: 'f88d45a', numbers: { minutes: 10, pending: 3 }, ageMs: 5_000 });

    expect(safeReport(stalled)).toEqual(stalled);
  });

  it('that the sync stands still for a cause not known loses it, and any text beside it', () => {
    const stalled = report({ kind: 'sync-stalled', message: `sync-stalled: ${VERSE}`, stack: VERSE });

    expect(safeReport(stalled)).toMatchObject({ message: 'sync-stalled: other', stack: null });
  });

  it('of a kind not known is an error, and one too old in its own eyes is taken without its age', () => {
    const parsed = clientErrorReportSchema.parse({ ...report({}), kind: VERSE, ageMs: -1 });

    expect([parsed.kind, parsed.ageMs]).toEqual(['error', undefined]);
  });

  it('keeps no field it was not made for', () => {
    expect(safeReport({ ...report({}), note: VERSE } as ClientErrorReport)).not.toHaveProperty('note');
  });

  it('is taken with a number out of bounds left out, and with a text where a number goes', () => {
    const parsed = clientErrorReportSchema.parse({ ...report({}), numbers: { mb: 12, width: -1, height: VERSE, other: VERSE } });

    expect(parsed.numbers).toEqual({ mb: 12 });
  });
});

describe('a page\'s path in a log', () => {
  it.each([
    ['/', '/'],
    ['/admin/songs/S1/arrangements/A1', '/admin/songs/*/arrangements/*'],
    ['/presentations/P1?remote=true&session=S1', '/presentations/*'],
    ['/invite#gpin_token', '/invite'],
    ['/watch/abc', '/watch/*'],
    ['/watch/songs', '/watch/*'],
    [`/${EMAIL}`, '/*'],
    ['/presentations/*', '/presentations/*'],
  ])('%s is %s', (path, safe) => {
    expect(safePath(path)).toBe(safe);
  });
});

describe('a browser in a log', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1', 'Safari 27 iOS'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36', 'Chrome 148 macOS'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0', 'Edge 148 Windows'],
    ['Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) gospel/2.0 Chrome/148.0.0.0 Electron/45.1.0 Safari/537.36', 'Electron 45 macOS'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', 'WebKit 605 iOS'],
    [EMAIL, 'other'],
    [undefined, 'other'],
  ])('%s is %s', (ua, said) => {
    expect(safeBrowser(ua)).toBe(said);
  });
});
