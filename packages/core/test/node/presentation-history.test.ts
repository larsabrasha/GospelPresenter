// A presentation's history (docs/planning.md, "History"; Lars, 2026-12-10): the server keeps a presentation as it was
// before a change to its details, theme or running order, as it keeps an event's; a restore gives it back. The
// mutators run as the sync runs them on the server (`now`, a clock the test sets) or on a device (no clock).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { HISTORY_VERSION_LIMIT, parsePresentationSnapshot, type MutatorCtx, type MutatorName } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const MIN = 60_000;
const DAY = 86_400_000;
/** 2026-12-10, noon UTC. */
const START = Date.UTC(2026, 11, 10, 12);

type Version = { id: string; userId: string; createdAt: number; data: string };

/** An organisation's database in memory, a clock, and the presentation P a week ahead (its event P with it): Välkommen, then the song S. */
async function church() {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const db: MutationDb = { core, rows };
  const clock = { now: START };
  const ctx = (userId: string, role: MutatorCtx['role'], device: boolean): MutatorCtx => ({ userId, role, ...(device ? {} : { now: clock.now }) });
  /** Runs a mutator as `user` would through the sync; `device` runs it as a device does, without the server's clock. */
  const run = (name: MutatorName, args: unknown, user = 'anna', { role = 'user' as MutatorCtx['role'], device = false } = {}) => runMutation(db, name, args, ctx(user, role, device));
  const versions = (presentation = 'P') => core.view<Version[]>('presentationHistoryView', { id: presentation }, async (sql, params) => rows(sql, params));
  const newest = async (presentation = 'P') => parsePresentationSnapshot((await versions(presentation))[0]!.data);
  /** The running order as it is: each item's id, in order. */
  const order = (presentation = 'P') => rows('SELECT id FROM presentation_items WHERE presentation_id = ? ORDER BY sort, id', [presentation]).map(([id]) => String(id));
  await run('createSong', { id: 'S', name: 'Härlig är jorden' });
  await run('createPresentation', { id: 'P', name: 'Söndag', eventDate: '2026-12-17', time: '11:00' });
  await run('addHeaderToPresentation', { itemId: 'H', presentationId: 'P', title: 'Välkommen' });
  await run('addSongToPresentation', { itemId: 'I', presentationId: 'P', songId: 'S' });
  // Anna's window from making it is past.
  clock.now += 31 * MIN;
  return { clock, run, versions, newest, order, rows };
}

describe('keeping versions of a presentation', () => {
  it('keeps the running order as it was before a change to it', async () => {
    const c = await church();

    await c.run('removeItem', { itemId: 'H' });

    expect((await c.newest()).items.map((i) => i.id)).toEqual(['H', 'I']);
  });

  it('keeps no new version for changes by the same person within 30 minutes', async () => {
    const c = await church();
    await c.run('renameItem', { itemId: 'H', title: 'Ett' });
    const count = (await c.versions()).length;

    c.clock.now += 29 * MIN;
    await c.run('renameItem', { itemId: 'H', title: 'Två' });

    expect((await c.versions()).length).toBe(count);
  });

  it('keeps a new version when someone else changes it within 30 minutes', async () => {
    const c = await church();
    await c.run('setItemNote', { itemId: 'I', note: 'Solo' });

    c.clock.now += MIN;
    await c.run('setItemNote', { itemId: 'I', note: 'Kör' }, 'bertil');

    expect([(await c.newest()).items[1]!.note, (await c.versions())[0]!.userId]).toEqual(['Solo', 'bertil']);
  });

  it('keeps no version on a device: versions come with the sync', async () => {
    const c = await church();
    const count = (await c.versions()).length;

    await c.run('removeItem', { itemId: 'H' }, 'anna', { device: true });

    expect((await c.versions()).length).toBe(count);
  });

  it('keeps one before its details change', async () => {
    const c = await church();

    await c.run('updatePresentation', { id: 'P', name: 'Högmässa', location: 'Kyrkan', themeId: 'classic' });

    expect(await c.newest()).toMatchObject({ name: 'Söndag', location: null, themeId: null, eventDate: '2026-12-17', time: '11:00' });
  });

  it('keeps one when its event changes what the two share', async () => {
    const c = await church();

    await c.run('updateEvent', { id: 'P', title: 'Julotta', at: c.clock.now });

    expect((await c.newest()).name).toBe('Söndag');
  });

  it('keeps none for a template', async () => {
    const c = await church();
    await c.run('createTemplate', { id: 'T', name: 'Mall' }, 'admin', { role: 'admin' });
    await c.run('addHeaderToPresentation', { itemId: 'TH', presentationId: 'T', title: 'Rubrik' }, 'admin', { role: 'admin' });

    await c.run('removeItem', { itemId: 'TH' }, 'admin', { role: 'admin' });

    expect(await c.versions('T')).toEqual([]);
  });

  it('keeps at most the limit, the oldest going', async () => {
    const c = await church();

    for (let i = 0; i < HISTORY_VERSION_LIMIT + 3; i++) {
      await c.run('renameItem', { itemId: 'H', title: `Rubrik ${i}` }, i % 2 ? 'anna' : 'bertil');
      c.clock.now += MIN;
    }

    const kept = await c.versions();
    expect([kept.length, parsePresentationSnapshot(kept.at(-1)!.data).items[0]!.title]).toEqual([HISTORY_VERSION_LIMIT, 'Rubrik 2']);
  });

  it('lets the history of a presentation more than 30 days past go, and keeps none for it', async () => {
    const c = await church();
    await c.run('removeItem', { itemId: 'H' });

    c.clock.now = Date.UTC(2027, 0, 20, 12);
    await c.run('renameItem', { itemId: 'I', title: 'Ny titel' }, 'bertil');

    expect(await c.versions()).toEqual([]);
  });

  it('keeps the history of a presentation without a date, however old', async () => {
    const c = await church();
    await c.run('createPresentation', { id: 'U', name: 'Utan datum' });
    await c.run('addHeaderToPresentation', { itemId: 'UH', presentationId: 'U', title: 'Rubrik' });
    c.clock.now += 31 * MIN;
    await c.run('removeItem', { itemId: 'UH' });
    const count = (await c.versions('U')).length;

    c.clock.now += 400 * DAY;
    await c.run('renameItem', { itemId: 'I', title: 'Något annat' }, 'bertil');

    expect((await c.versions('U')).length).toBe(count);
  });

  it('deletes the versions with the presentation when it is purged', async () => {
    const c = await church();
    await c.run('removeItem', { itemId: 'H' });
    await c.run('trashPresentation', { id: 'P', at: c.clock.now });

    await c.run('purgePresentation', { id: 'P' });

    expect(c.rows('SELECT count(*) FROM presentation_versions')[0]![0]).toBe(0);
  });
});

describe('restoring a version of a presentation', () => {
  /** P after Bertil's changes: Välkommen gone, a new heading Kollekt first, its name Högmässa. */
  async function changed() {
    const c = await church();
    await c.run('removeItem', { itemId: 'H' }, 'bertil');
    await c.run('addHeaderToPresentation', { itemId: 'K', presentationId: 'P', title: 'Kollekt', beforeItemId: 'I' }, 'bertil');
    await c.run('renamePresentation', { id: 'P', name: 'Högmässa' }, 'bertil');
    c.clock.now += MIN;
    return c;
  }

  it('gives the running order back, each item with its id, in its order', async () => {
    const c = await changed();
    const [version] = await c.versions();

    await c.run('restorePresentationVersion', { presentationId: 'P', versionId: version!.id, at: c.clock.now });

    expect(c.order()).toEqual(['H', 'I']);
  });

  it('gives the name back, and its event takes it', async () => {
    const c = await changed();
    const [version] = await c.versions();

    await c.run('restorePresentationVersion', { presentationId: 'P', versionId: version!.id, at: c.clock.now });

    expect(c.rows("SELECT p.name, e.title FROM presentations p JOIN events e ON e.id = p.id WHERE p.id = 'P'")[0]).toEqual(['Söndag', 'Söndag']);
  });

  it('keeps the presentation as it was before the restore', async () => {
    const c = await changed();
    const [version] = await c.versions();

    await c.run('restorePresentationVersion', { presentationId: 'P', versionId: version!.id, at: c.clock.now });

    expect((await c.newest()).items.map((i) => i.id)).toEqual(['K', 'I']);
  });

  it('brings back an item whose song has gone for good, shown as missing as it is today', async () => {
    const c = await church();
    await c.run('removeItem', { itemId: 'I' });
    await c.run('trashSong', { id: 'S', at: c.clock.now });
    await c.run('purgeSong', { id: 'S' });
    const [version] = await c.versions();

    await c.run('restorePresentationVersion', { presentationId: 'P', versionId: version!.id, at: c.clock.now });

    expect(c.order()).toEqual(['H', 'I']);
  });

  it('gives an item no overlay when its overlay was deleted since', async () => {
    const c = await church();
    await c.run('createOverlay', { id: 'O', title: 'Namnskylt', at: c.clock.now });
    await c.run('setItemOverlay', { itemId: 'I', overlayId: 'O' });
    c.clock.now += 31 * MIN;
    await c.run('removeItem', { itemId: 'I' });
    await c.run('deleteOverlay', { id: 'O' });
    const [version] = await c.versions();

    await c.run('restorePresentationVersion', { presentationId: 'P', versionId: version!.id, at: c.clock.now });

    expect(c.rows("SELECT overlay_id FROM presentation_items WHERE id = 'I'")[0]).toEqual([null]);
  });

  it('refuses a version of another presentation', async () => {
    const c = await changed();
    await c.run('createPresentation', { id: 'Q', name: 'Annan' });
    const [version] = await c.versions();

    const restore = c.run('restorePresentationVersion', { presentationId: 'Q', versionId: version!.id, at: c.clock.now });

    await expect(restore).rejects.toThrow('version not found');
  });
});
