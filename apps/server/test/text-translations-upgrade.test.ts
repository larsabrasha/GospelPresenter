// The upgrade to schema 41, the slideshows' and overlays' translations and a slideshow's seconds for each page
// (org-schema.ts): on every server adapter, a
// server stopped, its organisation's file taken back to an older version, and a server started on it again; and on a
// device, whose copy may have changes that were never sent.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { blankPage, SCHEMA_VERSION, type CustomPage } from '@gp/core';
import { Core } from '@gp/core/core';
import { httpTransport, SyncClient, type Transport } from '@gp/sync/client';
import { openWaSqlite } from '@gp/sync/wa-sqlite-node';
import { api, fileOf, serverDump, setRole, startAdapter, type AdapterName } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const ORG = 'org-1';
const ctx = { userId: 'anna', role: 'admin' as const };
const pageWith = (text: string): CustomPage => ({
  ...blankPage(),
  elements: [{ id: 'a', kind: 'text', x: 100, y: 100, w: 800, h: 160, text, size: 96, bold: false, italic: false, align: 'center', color: null }],
});

/** What a branch's step 38 did to a database here (org-schema.ts, 38). */
const BRANCH = [
  ...['kind TEXT', 'advance INTEGER', 'advance_at INTEGER', 'events_days INTEGER', 'events_days_at INTEGER', 'own_events TEXT', 'own_events_at INTEGER'].map((c) => `ALTER TABLE custom_slides ADD COLUMN ${c}`),
  'ALTER TABLE events ADD COLUMN loop INTEGER',
  'ALTER TABLE events ADD COLUMN loop_picture TEXT',
];
/** What takes today's database back to 39; a device's undo triggers, made anew at each start, name every column. */
const BACK_TO_39 = [
  'DROP TABLE text_translations',
  ...['ins', 'upd', 'del'].map((op) => `DROP TRIGGER IF EXISTS undo_custom_slides_${op}`),
  ...['page_seconds', 'page_seconds_at'].map((c) => `ALTER TABLE custom_slides DROP COLUMN ${c}`),
];
/** The statements that take today's database back to each version this may meet. */
const BACK: Record<number, string[]> = {
  37: [...BACK_TO_39, 'DROP TABLE song_part_translations'],
  38: [...BACK_TO_39, 'DROP TABLE song_part_translations', ...BRANCH],
  39: BACK_TO_39,
};
const backTo = (version: number) => [...BACK[version]!, `UPDATE _schema SET version = ${version}`];

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).toReversed()) await c();
});

const exec = (file: string, statements: string[]) => {
  const db = new DatabaseSync(file);
  for (const s of statements) db.exec(s);
  db.close();
};
const ask = (file: string, sql: string) => {
  const db = new DatabaseSync(file);
  const rows = db.prepare(sql).all().map((r) => ({ ...r }));
  db.close();
  return rows;
};

/** A device of anna's on `url`, or offline, over the SQLite given or a new one. */
async function phone(url: string, token: string, sqlite: Awaited<ReturnType<typeof openWaSqlite>>, online = true) {
  const http = httpTransport({ baseUrl: url, token });
  const transport: Transport = { post: async (path, body) => (online ? http.post(path, body) : Promise.reject(new Error('offline'))) };
  return SyncClient.open(sqlite, { transport, ctx, core: new Core() });
}

/** A server that has run with a church, a song and a slideshow in a presentation, then stopped, and its file taken back to `version`. */
async function older(name: AdapterName, version: number, more: string[] = []) {
  const dataDir = mkdtempSync(join(tmpdir(), 'gp-upgrade-'));
  cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const h = await startAdapter(name, { dataDir });
  const token = await setRole(h, ctx.userId, ORG, ctx.role);
  const sqlite = await openWaSqlite();
  const c = await phone(h.url, token, sqlite);
  await c.mutate('createSong', { id: 'S', name: 'Härlig är jorden' });
  await c.mutate('addSongPart', { id: 'P1', songId: 'S', labelText: null, content: 'Första' });
  await c.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [pageWith('Välkommen')], at: 1 });
  await c.mutate('createOverlay', { id: 'O', title: 'Kollekt', page: pageWith('Kollekt'), at: 1 });
  await c.mutate('createPresentation', { id: 'P', name: 'Söndag' });
  await c.mutate('addCustomSlideToPresentation', { itemId: 'I', presentationId: 'P', slideId: 'CS' });
  await c.sync();
  const before = await serverDump(h, ORG, ctx.userId);
  await h.close();
  const file = fileOf(dataDir, 'org');
  exec(file, [...backTo(version), ...more]);
  const start = async () => {
    const again = await startAdapter(name, { dataDir });
    // The same session: the global database was not touched.
    const dump = () => api<Awaited<ReturnType<typeof serverDump>>>(again, 'GET', '/api/debug/dump', { token });
    return { h: again, dump };
  };
  return { file, token, sqlite, client: c, before, start };
}

const versionOf = (file: string) => ask(file, 'SELECT version FROM _schema')[0]?.version;
const tablesOf = (file: string) => ask(file, "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%translations' ORDER BY name").map((r) => r.name);
const secondsOf = (file: string) => ask(file, "SELECT name FROM pragma_table_info('custom_slides') WHERE name LIKE 'page_seconds%' ORDER BY cid").map((r) => r.name);

describe.each(adapters)('%s adapter: a server with an older database', (name) => {
  it.each([37, 38, 39])('from version %i gets the table and the columns, every row as it was, and no row sent again', async (version) => {
    const o = await older(name, version);

    const s = await o.start();
    const { status, body } = await s.dump();
    await s.h.close();

    expect([status, versionOf(o.file), tablesOf(o.file)]).toEqual([200, SCHEMA_VERSION, ['song_part_translations', 'text_translations']]);
    expect(body.changes).toEqual(o.before.changes);
    // The branch's columns stay, empty, and nothing reads them.
    for (const t of ['songs', 'song_parts', 'custom_slides', 'overlays', 'presentations', 'presentation_items'] as const) expect(body.tables[t]).toMatchObject(o.before.tables[t]);
    expect(body.tables.text_translations).toEqual([]);
    expect([secondsOf(o.file), body.tables.custom_slides.map((r) => [r.page_seconds, r.page_seconds_at])]).toEqual([['page_seconds', 'page_seconds_at'], [[null, null]]]);
  });

  it.each([38, 39])('from version %i that is started again is as it was after the first time', async (version) => {
    const o = await older(name, version);
    const once = await o.start();
    const first = (await once.dump()).body;
    await once.h.close();

    const twice = await o.start();
    const { status, body } = await twice.dump();
    await twice.h.close();

    expect([status, versionOf(o.file), secondsOf(o.file)]).toEqual([200, SCHEMA_VERSION, ['page_seconds', 'page_seconds_at']]);
    expect(body).toEqual(first);
  });

  it.each([37, 39])('that is stopped halfway from version %i is as it was, and goes the whole way the next time', async (version) => {
    // Something in the way of the last step: a view of the table's name, which its index cannot be made on.
    const o = await older(name, version, ['CREATE VIEW text_translations AS SELECT 1 AS owner_id']);
    const first = await o.start();
    const failed = (await first.dump()).status;
    await first.h.close();
    const halfway = [versionOf(o.file), tablesOf(o.file), secondsOf(o.file)];
    exec(o.file, ['DROP VIEW text_translations']);

    const second = await o.start();
    const { status, body } = await second.dump();
    await second.h.close();

    expect([failed, halfway]).toEqual([500, [version, version === 37 ? [] : ['song_part_translations'], []]]);
    expect([status, versionOf(o.file), secondsOf(o.file), body.tables.custom_slides]).toEqual([200, SCHEMA_VERSION, ['page_seconds', 'page_seconds_at'], o.before.tables.custom_slides]);
  });

  it('takes what an older app had waiting, once the app is updated too, and loses none of it', async () => {
    const o = await older(name, 39);
    const s = await o.start();
    cleanups.push(() => s.h.close());
    // The older app, with no network: its changes wait in its own copy, which has no such table.
    const offline = await phone(s.h.url, o.token, o.sqlite, false);
    await offline.mutate('updateCustomSlide', { id: 'CS', pages: [pageWith('Skrivet utan nät')], at: 5 });
    await offline.mutate('updateOverlay', { id: 'O', page: pageWith('Också utan nät'), at: 5 });
    await offline.mutate('updateSongPart', { id: 'P1', content: 'Ändrad utan nät' });
    for (const sql of [...backTo(39), "UPDATE _sync_meta SET cookie = replace(cookie, 's41.', 's39.')"]) await o.sqlite.query(sql);
    // Meanwhile an updated app gives the slideshow a time for each page, which the older one's change knows nothing of.
    const other = await phone(s.h.url, o.token, await openWaSqlite());
    await other.pull();
    await other.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 9 });
    await other.sync();

    const updated = await phone(s.h.url, o.token, o.sqlite);
    const waiting = (await updated.pending()).map((m) => m.name);
    await updated.sync();

    const { body } = await s.dump();
    const texts = [...body.tables.custom_slides.map((r) => r.pages), ...body.tables.overlays.map((r) => r.content), ...body.tables.song_parts.map((r) => r.content)].map(String);
    expect([waiting, updated.rejected, await updated.pending()]).toEqual([['updateCustomSlide', 'updateOverlay', 'updateSongPart'], [], []]);
    expect(['Skrivet utan nät', 'Också utan nät', 'Ändrad utan nät'].map((t, i) => texts[i]!.includes(t))).toEqual([true, true, true]);
    expect(body.tables.custom_slides[0]?.page_seconds).toBe(8);
    expect(await updated.dump()).toEqual(body.tables);
  });
});

describe("a device's copy", () => {
  /** A copy of today's with a slideshow, a change of it waiting, taken back to `version`. */
  async function copy(version: number) {
    const sqlite = await openWaSqlite();
    const c = await phone('http://127.0.0.1:9', 'none', sqlite, false);
    await c.mutate('createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [pageWith('Välkommen')], at: 1 });
    for (const s of backTo(version)) await sqlite.query(s);
    return sqlite;
  }
  const first = async (sqlite: Awaited<ReturnType<typeof openWaSqlite>>, sql: string) => (await sqlite.query(sql)).rows.map((r) => r[0]);

  it.each([37, 38, 39])('from version %i can take a translation and seconds for each page at once, its waiting change still first', async (version) => {
    const sqlite = await copy(version);

    const c = await phone('http://127.0.0.1:9', 'none', sqlite, false);
    await c.mutate('setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Välkommen' });
    await c.mutate('updateCustomSlide', { id: 'CS', pageSeconds: 8, at: 2 });

    const { text_translations, custom_slides } = await c.dump();
    expect([text_translations.map((t) => t.id), custom_slides.map((r) => r.page_seconds)]).toEqual([['CS:a:uk'], [8]]);
    expect((await c.pending()).map((m) => m.name)).toEqual(['createCustomSlide', 'setTextTranslation', 'updateCustomSlide']);
  });

  it('closed halfway through is as it was, and the next tab brings it the whole way', async () => {
    const sqlite = await copy(37);
    const closes = { ...sqlite, query: (sql: string, params?: unknown[]) => (sql.includes('text_translations_by_owner') ? Promise.reject(new Error('closed')) : sqlite.query(sql, params)) };
    await expect(phone('http://127.0.0.1:9', 'none', closes, false)).rejects.toThrow('closed');
    const halfway = [await first(sqlite, 'SELECT version FROM _schema'), await first(sqlite, "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%translations'")];

    const c = await phone('http://127.0.0.1:9', 'none', sqlite, false);

    expect([halfway, await first(sqlite, 'SELECT version FROM _schema'), (await c.pending()).map((m) => m.name)]).toEqual([[[37], []], [SCHEMA_VERSION], ['createCustomSlide']]);
  });

  it('opened by a second tab once the first has upgraded it is left as it is', async () => {
    const sqlite = await copy(39);
    const one = await phone('http://127.0.0.1:9', 'none', sqlite, false);
    await one.mutate('setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 'a', lang: 'uk', content: 'Ласкаво просимо', sourceText: 'Välkommen' });
    const before = await one.dump();

    const two = await phone('http://127.0.0.1:9', 'none', sqlite, false);

    expect([two.id, await two.dump(), (await two.pending()).length]).toEqual([one.id, before, 2]);
  });
});
