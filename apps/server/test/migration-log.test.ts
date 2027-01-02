// A database that will not open is a line in the log and stays closed (migration-log.ts), on every adapter: the server
// is stopped, its file changed as a newer version or a fault would leave it, and the server started again on it. In
// workerd it is the organisation's own object that fails, in its constructor.
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@gp/core';
import { GLOBAL_SCHEMA_VERSION } from '../src/global/index.ts';
import { api, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

type Line = Record<string, unknown>;
const NEWER = 'UPDATE _schema SET version = 999';
const TRIES = 13;
const PLACES = expect.arrayContaining([expect.stringMatching(/^[\w.-]+:\d+:\d+$/)]) as string[];

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).toReversed()) await c();
});

/** Every database under `dir` that is ours: an organisation's or the global one, not Miniflare's own. */
function fileOf(dir: string, which: 'org' | 'global'): string {
  const ours = which === 'org' ? /^org-|OrgDurableObject/ : /^global\.|D1DatabaseObject/;
  const file = readdirSync(dir, { recursive: true }).map(String).find((f) => ours.test(f) && f.endsWith('.sqlite') && basename(f) !== 'metadata.sqlite');
  if (!file) throw new Error(`no ${which} database in ${dir}`);
  return join(dir, file);
}

/** A server that has run with one organisation, then stopped, and `change` made to one of its files. */
async function changed(name: AdapterName, which: 'org' | 'global', change: (file: string) => void) {
  const dataDir = mkdtempSync(join(tmpdir(), 'gp-migration-'));
  cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const h = await startAdapter(name, { dataDir });
  const token = await setRole(h, 'anna', 'org-1', 'admin');
  await api(h, 'GET', '/api/debug/dump', { token });
  await h.close();
  change(fileOf(dataDir, which));
  const lines: Line[] = [];
  const start = async () => {
    const again = await startAdapter(name, { dataDir, log: (e) => lines.push(e) });
    cleanups.push(() => again.close());
    return again;
  };
  const failures = () => lines.filter((l) => l.event === 'migration-failed');
  return { token, lines, start, failures };
}

const sql = (statement: string) => (file: string) => {
  const db = new DatabaseSync(file);
  db.exec(statement);
  db.close();
};

const asked = async (h: Harness, token: string, times = 1) => {
  const statuses: number[] = [];
  for (let i = 0; i < times; i++) statuses.push((await api(h, 'GET', '/api/debug/dump', { token })).status);
  return statuses;
};

describe.each(adapters)('%s adapter: a database that will not open', (name) => {
  it('is logged with the organisation, its version and the one wanted, and is not served', async () => {
    const { token, start, failures } = await changed(name, 'org', sql(NEWER));
    const h = await start();

    const statuses = await asked(h, token);

    expect(statuses).toEqual([500]);
    await waitFor(async () => failures().length > 0, 5000);
    expect(failures()).toEqual([{ event: 'migration-failed', scope: 'org', orgId: 'org-1', from: 999, to: SCHEMA_VERSION, error: 'Error', code: 'schema-too-new', at: PLACES }]);
  });

  it('is logged also when what fails comes after the migration', async () => {
    const { token, start, failures } = await changed(name, 'org', sql('DROP TABLE presentation_items'));
    const h = await start();

    const statuses = await asked(h, token);

    expect(statuses).toEqual([500]);
    await waitFor(async () => failures().length > 0, 5000);
    expect(failures()).toMatchObject([{ scope: 'org', from: SCHEMA_VERSION, to: SCHEMA_VERSION, code: 'sqlite-missing-table' }]);
  });

  // In workerd this is what tells that the count outlives the object whose constructor threw.
  it('is ten lines at most, however many requests try it', async () => {
    const { token, lines, start, failures } = await changed(name, 'org', sql(NEWER));
    const h = await start();

    const statuses = await asked(h, token, TRIES);
    await api(h, 'GET', '/api/debug/dump', { token: 'nobody' });

    expect(statuses).toEqual(Array.from({ length: TRIES }, () => 500));
    await waitFor(async () => failures().length >= 10, 5000);
    expect(failures()).toHaveLength(10);
    expect(lines.filter((l) => l.event === 'server-error').length).toBeLessThanOrEqual(10);
  });

  it('is logged when it is the global one', async () => {
    const { token, start, failures } = await changed(name, 'global', sql(NEWER));

    // Node's server does not start without it; the Worker answers each request with the error.
    const told = await start().then(
      (h) => asked(h, token),
      (e: Error) => e.message,
    );

    expect(told).toEqual(name === 'workers' ? [500] : 'schema-too-new');
    await waitFor(async () => failures().length > 0, 5000);
    expect(failures()).toEqual([{ event: 'migration-failed', scope: 'global', orgId: null, from: 999, to: GLOBAL_SCHEMA_VERSION, error: 'Error', code: 'schema-too-new', at: PLACES }]);
  });
});

/** The global database as version 20 had it, before the new features' choices (migration-new-features.test.ts). */
const VERSION_20 = 'DROP TABLE new_features; DROP TABLE new_feature_targets; UPDATE _schema SET version = 20';

describe.each(adapters)('%s adapter: a server updated past global version 20', (name) => {
  it('goes on with the sessions it had', async () => {
    const { token, start, failures } = await changed(name, 'global', sql(VERSION_20));
    const h = await start();

    const statuses = await asked(h, token);

    expect(statuses).toEqual([200]);
    expect(failures()).toEqual([]);
  });

  it('is at version 20 still when the migration stops halfway, and says so', async () => {
    // An index with the second table's name stops the second statement, when the first has run.
    const { token, start, failures } = await changed(name, 'global', sql(`${VERSION_20}; CREATE INDEX new_feature_targets ON orgs (name)`));

    await start().then((h) => asked(h, token), () => undefined);

    await waitFor(async () => failures().length > 0, 5000);
    expect(failures()[0]).toMatchObject({ scope: 'global', from: 20, to: GLOBAL_SCHEMA_VERSION });
  });
});

describe.each(adapters.filter((a) => a !== 'workers'))('%s adapter: a file that is no database', (name) => {
  const broken = (file: string) => {
    for (const f of [`${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
    writeFileSync(file, 'not a database, but long enough to have a header'.repeat(20));
  };

  it('is logged without a version', async () => {
    const { token, start, failures } = await changed(name, 'org', broken);
    const h = await start();

    const statuses = await asked(h, token);

    expect(statuses).toEqual([500]);
    expect(failures()).toMatchObject([{ scope: 'org', orgId: 'org-1', from: null, to: SCHEMA_VERSION, code: 'sqlite-corrupt' }]);
  });

  it.skipIf(process.platform === 'win32').each([
    ['a file that is no database', broken],
    ['a newer version', sql(NEWER)],
  ])('is closed again after each try: %s', async (_, change) => {
    const { token, start } = await changed(name, 'org', change);
    const h = await start();
    await asked(h, token);
    const before = readdirSync('/dev/fd').length;

    await asked(h, token, 8);

    expect(readdirSync('/dev/fd').length).toBeLessThan(before + 4); // eight tries, each a file and its log, left none open
  });
});
