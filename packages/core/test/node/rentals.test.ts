// Uthyrning (docs/planning.md, "Rentals"): an experiment a Superadmin turns on for one church; while it is on, an
// event with a renter is a rental, which only an Admin makes or changes.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const user: MutatorCtx = { userId: 'u', role: 'user', now: 1000 };
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };
const superAdmin: MutatorCtx = { userId: 's', role: 'superAdmin', now: 1000 };

/** An organisation's database in memory, migrated by the core, and a core over it. */
function org(): MutationDb & { view: <T>(name: string, args: unknown) => Promise<T> } {
  const db0 = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db0.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, view: (name, args) => core.view(name, args, async (sql, params) => rows(sql, params)) };
}

const party = { id: 'e1', title: 'Bröllopsfest', date: '2026-12-12', time: '14:00', at: 1 };

/** A church with rentals on, and an event an Admin has made a rental of the Bergs'. */
async function rentedParty() {
  const o = org();
  await runMutation(o, 'setRentals', { on: true }, superAdmin);
  await runMutation(o, 'createEvent', party, admin);
  await runMutation(o, 'setEventRental', { id: 'e1', renter: 'Familjen Berg', contact: '070-123 45 67', at: 2 }, admin);
  return o;
}

describe('rentals', () => {
  it('is off for a church until a Superadmin turns it on', async () => {
    const o = org();
    const before = await o.view<boolean>('rentalsView', {});

    await runMutation(o, 'setRentals', { on: true }, superAdmin);

    expect([before, await o.view<boolean>('rentalsView', {})]).toEqual([false, true]);
  });

  it('is turned on by no Admin', async () => {
    const o = org();

    await expect(runMutation(o, 'setRentals', { on: true }, admin)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a renter while the church has rentals off', async () => {
    const o = org();
    await runMutation(o, 'createEvent', party, admin);

    await expect(runMutation(o, 'setEventRental', { id: 'e1', renter: 'Familjen Berg', at: 2 }, admin)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('shows the renter and how to reach them on the event', async () => {
    const o = await rentedParty();

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ renter: 'Familjen Berg', renterContact: '070-123 45 67' });
  });

  it('refuses a user who makes an event a rental', async () => {
    const o = org();
    await runMutation(o, 'setRentals', { on: true }, superAdmin);
    await runMutation(o, 'createEvent', party, user);

    await expect(runMutation(o, 'setEventRental', { id: 'e1', renter: 'Familjen Berg', at: 2 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a user who changes a rental', async () => {
    const o = await rentedParty();

    await expect(runMutation(o, 'updateEvent', { id: 'e1', time: '18:00', at: 3 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a user who renames the presentation of a rental, which would rename the rental', async () => {
    const o = await rentedParty();
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Bröllopsfest', at: 3 }, admin);

    await expect(runMutation(o, 'renamePresentation', { id: 'p1', name: 'Annat' }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a user who moves the presentation of a rental to another day, which would move the rental', async () => {
    const o = await rentedParty();
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Bröllopsfest', at: 3 }, admin);

    await expect(runMutation(o, 'updatePresentation', { id: 'p1', eventDate: '2026-12-13' }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a user who links the presentation of a rental to another event, which would unlink the rental', async () => {
    const o = await rentedParty();
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Bröllopsfest', at: 3 }, admin);
    await runMutation(o, 'createEvent', { ...party, id: 'e2', title: 'Gudstjänst' }, user);

    await expect(runMutation(o, 'linkEventPresentation', { eventId: 'e2', presentationId: 'p1', at: 4 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a user who puts the presentation of a trashed rental in the calendar, which would unlink the rental', async () => {
    const o = await rentedParty();
    await runMutation(o, 'createPresentationForEvent', { eventId: 'e1', presentationId: 'p1', name: 'Bröllopsfest', at: 3 }, admin);
    await runMutation(o, 'trashEvent', { id: 'e1', at: 4 }, admin);

    await expect(runMutation(o, 'createEventFromPresentation', { presentationId: 'p1', eventId: 'e2', at: 5 }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('leaves a trashed rental in the trash when a user empties it', async () => {
    const o = await rentedParty();
    await runMutation(o, 'trashEvent', { id: 'e1', at: 3 }, admin);

    await runMutation(o, 'emptyTrash', {}, user);

    expect(await o.rows("SELECT id FROM events WHERE id = 'e1'", [])).toEqual([['e1']]);
  });

  it('empties a trashed rental for an Admin', async () => {
    const o = await rentedParty();
    await runMutation(o, 'trashEvent', { id: 'e1', at: 3 }, admin);

    await runMutation(o, 'emptyTrash', {}, admin);

    expect(await o.rows("SELECT id FROM events WHERE id = 'e1'", [])).toEqual([]);
  });

  it('lets a user change a rental again once the church has rentals off', async () => {
    const o = await rentedParty();
    await runMutation(o, 'setRentals', { on: false }, superAdmin);

    await runMutation(o, 'updateEvent', { id: 'e1', time: '18:00', at: 3 }, user);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ time: '18:00', renter: 'Familjen Berg' });
  });

  it('takes the contact away with the renter when the event is no rental any more', async () => {
    const o = await rentedParty();

    await runMutation(o, 'setEventRental', { id: 'e1', renter: null, at: 3 }, admin);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ renter: null, renterContact: null });
  });

  it('makes a rental of an event from a rental’s template', async () => {
    const o = org();
    await runMutation(o, 'setRentals', { on: true }, superAdmin);
    await runMutation(o, 'createEvent', { id: 't1', title: 'Uthyrning', date: null, isTemplate: true, at: 1 }, admin);
    await runMutation(o, 'setEventRental', { id: 't1', renter: '', at: 2 }, admin);

    await runMutation(o, 'createEvent', { ...party, template: 't1' }, admin);

    expect(await o.view('eventView', { id: 'e1' })).toMatchObject({ renter: '' });
  });

  it('refuses a user an event from a rental’s template', async () => {
    const o = org();
    await runMutation(o, 'setRentals', { on: true }, superAdmin);
    await runMutation(o, 'createEvent', { id: 't1', title: 'Uthyrning', date: null, isTemplate: true, at: 1 }, admin);
    await runMutation(o, 'setEventRental', { id: 't1', renter: '', at: 2 }, admin);

    await expect(runMutation(o, 'createEvent', { ...party, template: 't1' }, user)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('finds a rental by its renter in the search', async () => {
    const o = await rentedParty();

    const rows = await o.view<{ search: string }[]>('calendarListView', { all: true });

    expect(rows[0]?.search).toContain('familjen berg');
  });

  it('leaves the renter out of the search once the church has rentals off', async () => {
    const o = await rentedParty();
    await runMutation(o, 'setRentals', { on: false }, superAdmin);

    const rows = await o.view<{ search: string }[]>('calendarListView', { all: true });

    expect(rows[0]?.search).not.toContain('familjen berg');
  });
});
