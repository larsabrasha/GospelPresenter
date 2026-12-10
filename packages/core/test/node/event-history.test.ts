// An event's history (docs/planning.md, "History"; Lars, 2026-12-10): the server keeps an event as it was before a change
// to what it holds, as it keeps a song's; a restore gives it back. The mutators run as the sync runs them on the server
// (`now`, a clock the test sets) or on a device (no clock).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { HISTORY_VERSION_LIMIT, parseEventSnapshot, type MutatorCtx, type MutatorName } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const MIN = 60_000;
const DAY = 86_400_000;
/** 2026-12-10, noon UTC. */
const START = Date.UTC(2026, 11, 10, 12);

type Version = { id: string; userId: string; createdAt: number; data: string };

/** An organisation's database in memory, a clock, and the event E, a week ahead, with a field Predikan of Kalle's. */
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
  const view = <T,>(name: string, args: unknown) => core.view<T>(name, args, async (sql, params) => rows(sql, params));
  const versions = (event = 'E') => view<Version[]>('eventHistoryView', { id: event });
  const newest = async (event = 'E') => parseEventSnapshot((await versions(event))[0]!.data);
  await run('createEvent', { id: 'E', title: 'Gudstjänst', date: '2026-12-17', time: '11:00', at: clock.now });
  await run('addEventField', { id: 'F1', eventId: 'E', name: 'Predikan', entries: [{ text: 'Kalle' }] });
  // Anna's window from making the event is past.
  clock.now += 31 * MIN;
  return { clock, run, view, versions, newest, rows };
}

describe('keeping versions of an event', () => {
  it('keeps the event as it was before a change', async () => {
    const c = await church();

    await c.run('updateEvent', { id: 'E', title: 'Högmässa', at: c.clock.now });

    expect((await c.newest()).title).toBe('Gudstjänst');
  });

  it('keeps no new version for changes by the same person within 30 minutes', async () => {
    const c = await church();
    await c.run('updateEvent', { id: 'E', title: 'Ett', at: c.clock.now });
    const count = (await c.versions()).length;

    c.clock.now += 29 * MIN;
    await c.run('updateEvent', { id: 'E', title: 'Två', at: c.clock.now });

    expect((await c.versions()).length).toBe(count);
  });

  it('keeps a new version when someone else changes the event within 30 minutes', async () => {
    const c = await church();
    await c.run('updateEvent', { id: 'E', title: 'Annas titel', at: c.clock.now });

    c.clock.now += MIN;
    await c.run('updateEvent', { id: 'E', title: 'Bertils titel', at: c.clock.now }, 'bertil');

    expect([(await c.newest()).title, (await c.versions())[0]!.userId]).toEqual(['Annas titel', 'bertil']);
  });

  it('keeps no version on a device: versions come with the sync', async () => {
    const c = await church();
    const count = (await c.versions()).length;

    await c.run('updateEvent', { id: 'E', title: 'Ändrad', at: c.clock.now }, 'anna', { device: true });

    expect((await c.versions()).length).toBe(count);
  });

  it('keeps what the event holds: its times, its rooms by name and its fields with their ids', async () => {
    const c = await church();
    await c.run('createRoom', { id: 'R', name: 'Kyrksalen', at: c.clock.now }, 'anna', { role: 'admin' });
    await c.run('setEventRooms', { eventId: 'E', roomIds: ['R'], at: c.clock.now });
    c.clock.now += 31 * MIN;

    await c.run('updateEvent', { id: 'E', note: 'Nyckel hos vaktmästaren', at: c.clock.now });

    expect(await c.newest()).toMatchObject({
      title: 'Gudstjänst',
      date: '2026-12-17',
      time: '11:00',
      note: null,
      rooms: [{ id: 'R', name: 'Kyrksalen' }],
      fields: [{ id: 'F1', name: 'Predikan', entries: [{ text: 'Kalle' }] }],
    });
  });

  it.each([
    ['addEventField', { id: 'F2', eventId: 'E', name: 'Musik' }],
    ['updateEventField', { id: 'F1', entries: [{ text: 'Lisa' }] }],
    ['moveEventField', { id: 'F1', to: 1 }],
    ['removeEventField', { id: 'F1' }],
    ['setEventRooms', { eventId: 'E', roomIds: [], at: START }],
  ] as const)('%s keeps a version first', async (name, args) => {
    const c = await church();
    const count = (await c.versions()).length;

    await c.run(name, args);

    expect((await c.versions()).length).toBe(count + 1);
  });

  it('keeps a version when the linked presentation renames the event', async () => {
    const c = await church();
    await c.run('createPresentationForEvent', { eventId: 'E', presentationId: 'P', name: 'Gudstjänst', at: c.clock.now }, 'anna', { role: 'admin' });
    c.clock.now += 31 * MIN;

    await c.run('updatePresentation', { id: 'P', name: 'Julotta' }, 'anna', { role: 'admin' });

    expect([(await c.newest()).title, await c.view('eventView', { id: 'E' })]).toEqual(['Gudstjänst', expect.objectContaining({ title: 'Julotta' })]);
  });

  it('keeps at most 20 versions, dropping the oldest', async () => {
    const c = await church();
    for (let i = 0; i < HISTORY_VERSION_LIMIT + 3; i++) {
      c.clock.now += 31 * MIN;
      await c.run('updateEvent', { id: 'E', title: `Titel ${i}`, at: c.clock.now });
    }

    const kept = await c.versions();
    expect([kept.length, parseEventSnapshot(kept.at(-1)!.data).title]).toEqual([HISTORY_VERSION_LIMIT, 'Titel 2']);
  });

  it('keeps no version of a template', async () => {
    const c = await church();
    await c.run('createEvent', { id: 'T', title: 'Mall', date: null, isTemplate: true, at: c.clock.now }, 'anna', { role: 'admin' });
    c.clock.now += 31 * MIN;

    await c.run('updateEvent', { id: 'T', title: 'Mall 2', at: c.clock.now }, 'anna', { role: 'admin' });

    expect(await c.versions('T')).toEqual([]);
  });

  it('keeps no version of an event more than 30 days past', async () => {
    const c = await church();
    await c.run('createEvent', { id: 'OLD', title: 'I oktober', date: '2026-10-04', at: c.clock.now });
    c.clock.now += 31 * MIN;

    await c.run('updateEvent', { id: 'OLD', title: 'Ändrad', at: c.clock.now });

    expect(await c.versions('OLD')).toEqual([]);
  });

  it('lets an event’s history go once it is more than 30 days past, when a version is kept', async () => {
    const c = await church();
    await c.run('updateEvent', { id: 'E', title: 'Ändrad', at: c.clock.now });
    await c.run('createEvent', { id: 'LATER', title: 'Påsk', date: '2027-03-28', at: c.clock.now });
    c.clock.now = Date.UTC(2027, 0, 17, 12) + DAY; // 31 days after E

    await c.run('updateEvent', { id: 'LATER', title: 'Påskdagen', at: c.clock.now });

    expect([(await c.versions('E')).length, (await c.versions('LATER')).length]).toEqual([0, 1]);
  });

  it('deletes the versions with the event when it is purged', async () => {
    const c = await church();
    await c.run('updateEvent', { id: 'E', title: 'Ändrad', at: c.clock.now });
    await c.run('trashEvent', { id: 'E', at: c.clock.now });

    await c.run('purgeEvent', { id: 'E' });

    expect(await c.versions()).toEqual([]);
  });
});

describe('restoring a version of an event', () => {
  /** The event changed after a version was kept: its title, Kalle's field to Lisa, a field removed and one added. */
  async function changed() {
    const c = await church();
    await c.run('addEventField', { id: 'F2', eventId: 'E', name: 'Musik', entries: [{ text: 'Kören' }] });
    const version = (await c.versions())[0]!.id;
    await c.run('updateEvent', { id: 'E', title: 'Högmässa', time: '10:00', at: c.clock.now });
    await c.run('updateEventField', { id: 'F1', entries: [{ text: 'Lisa' }] });
    await c.run('removeEventField', { id: 'F2' });
    await c.run('addEventField', { id: 'F3', eventId: 'E', name: 'Ljud' });
    c.clock.now += MIN;
    return { ...c, version };
  }

  it('gives the event back what it held, its fields with their ids', async () => {
    const c = await changed();

    await c.run('restoreEventVersion', { eventId: 'E', versionId: c.version, at: c.clock.now }, 'bertil');

    const page = await c.view<{ title: string; time: string; fields: { id: string; entries: unknown[] }[] }>('eventView', { id: 'E' });
    expect([page.title, page.time, page.fields.map((f) => [f.id, f.entries])]).toEqual(['Gudstjänst', '11:00', [['F1', [{ text: 'Kalle' }]]]]);
  });

  it('keeps the event as it was before the restore, within the same person’s 30 minutes too', async () => {
    const c = await changed();

    await c.run('restoreEventVersion', { eventId: 'E', versionId: c.version, at: c.clock.now });

    expect((await c.newest()).title).toBe('Högmässa');
  });

  it('makes no rental for one who is no Admin, restoring a version that was one', async () => {
    const c = await church();
    await c.run('setRentals', { on: true }, 'super', { role: 'superAdmin' });
    await c.run('setEventRental', { id: 'E', renter: 'Familjen Berg', at: c.clock.now }, 'admin', { role: 'admin' });
    c.clock.now += 31 * MIN;
    await c.run('setEventRental', { id: 'E', renter: null, at: c.clock.now }, 'admin', { role: 'admin' });
    const [rental] = await c.versions();

    await c.run('restoreEventVersion', { eventId: 'E', versionId: rental!.id, at: c.clock.now });

    expect([parseEventSnapshot(rental!.data).renter, (await c.view<{ renter: string | null }>('eventView', { id: 'E' })).renter]).toEqual(['Familjen Berg', null]);
  });

  it('gives an Admin the renter back with the version', async () => {
    const c = await church();
    await c.run('setRentals', { on: true }, 'super', { role: 'superAdmin' });
    await c.run('setEventRental', { id: 'E', renter: 'Familjen Berg', at: c.clock.now }, 'admin', { role: 'admin' });
    c.clock.now += 31 * MIN;
    await c.run('setEventRental', { id: 'E', renter: null, at: c.clock.now }, 'admin', { role: 'admin' });
    const [rental] = await c.versions();

    await c.run('restoreEventVersion', { eventId: 'E', versionId: rental!.id, at: c.clock.now }, 'admin', { role: 'admin' });

    expect((await c.view<{ renter: string | null }>('eventView', { id: 'E' })).renter).toBe('Familjen Berg');
  });

  it('refuses a version of another event', async () => {
    const c = await changed();
    await c.run('createEvent', { id: 'OTHER', title: 'Annat', date: '2026-12-20', at: c.clock.now });

    await expect(c.run('restoreEventVersion', { eventId: 'OTHER', versionId: c.version, at: c.clock.now })).rejects.toMatchObject({ code: 'not-found' });
  });
});
