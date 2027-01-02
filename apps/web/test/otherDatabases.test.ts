import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as SQLite from '@journeyapps/wa-sqlite';

// What the device's other databases name of videos (otherDatabases.ts). A file no one names is deleted, so "cannot be read
// now" must never come out as "names none". SQLite's own part is faked: each database answers, fails or never answers.

type Answer = () => Promise<string[]>;
let answers: Record<string, Answer>;

const failsWith = (code: number): Answer => () => Promise.reject(Object.assign(new Error('sqlite'), { code }));

beforeEach(() => {
  vi.resetModules();
  vi.doMock('@journeyapps/wa-sqlite/dist/wa-sqlite.mjs', () => ({ default: async () => ({}) }));
  vi.doMock('@journeyapps/wa-sqlite/dist/wa-sqlite.wasm?url', () => ({ default: '' }));
  vi.doMock('@journeyapps/wa-sqlite/src/examples/OPFSCoopSyncVFS.js', () => ({ OPFSCoopSyncVFS: { create: async () => ({}) } }));
  vi.doMock('@journeyapps/wa-sqlite', () => ({ ...SQLite, Factory: () => ({ vfs_register: () => {}, open_v2: async (file: string) => file }) }));
  vi.doMock('@gp/sync/wa-sqlite-api', () => ({
    waSqliteConnection: (_sqlite3: unknown, file: string) => ({
      query: async (sql: string) => ({ rows: sql.includes('sqlite_master') ? [[1]] : (await answers[file]!()).map((hash) => [hash]) }),
      close: async () => {},
    }),
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock('@journeyapps/wa-sqlite/dist/wa-sqlite.mjs');
  vi.doUnmock('@journeyapps/wa-sqlite/dist/wa-sqlite.wasm?url');
  vi.doUnmock('@journeyapps/wa-sqlite/src/examples/OPFSCoopSyncVFS.js');
  vi.doUnmock('@journeyapps/wa-sqlite');
  vi.doUnmock('@gp/sync/wa-sqlite-api');
});

/** Asks the databases, each by its answer. */
async function ask(of: Record<string, Answer>) {
  answers = of;
  const { videosOfOthers } = await import('../src/db/otherDatabases.ts');
  return videosOfOthers(Object.keys(of));
}

describe('the videos the other databases name', () => {
  it('are each one’s own', async () => {
    const named = await ask({ 'gp-a.db': async () => ['one', 'two'], 'gp-b.db': async () => [] });

    expect(named).toEqual(new Map([['gp-a.db', new Set(['one', 'two'])], ['gp-b.db', new Set()]]));
  });

  it.each([
    ['damaged', SQLite.SQLITE_CORRUPT],
    ['no database', SQLite.SQLITE_NOTADB],
  ])('are none for a file that is %s', async (_what, code) => {
    const named = await ask({ 'gp-a.db': async () => ['one'], 'gp-b.db': failsWith(code) });

    expect(named).toEqual(new Map([['gp-a.db', new Set(['one'])], ['gp-b.db', new Set()]]));
  });

  it.each([
    ['held by another window', SQLite.SQLITE_BUSY],
    ['not to be read from the disk', SQLite.SQLITE_IOERR],
  ])('are not known when one of them is %s', async (_what, code) => {
    const named = await ask({ 'gp-a.db': async () => ['one'], 'gp-b.db': failsWith(code) });

    expect(named).toBeNull();
  });

  it('are not known when one of them has not answered in five seconds', async () => {
    vi.useFakeTimers();

    const asked = ask({ 'gp-a.db': async () => ['one'], 'gp-b.db': () => new Promise(() => {}) });
    await vi.advanceTimersByTimeAsync(5_000);

    expect(await Promise.race([asked, Promise.resolve('waiting')])).toBeNull();
  });
});
