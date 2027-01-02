// What only an Admin may change (permissions.ts, D24, spec 03 Q3): outputs, rooms, calendars, templates and the languages to translate to, done by an
// Admin and refused to a member. Found unchecked by the first mutation run (docs/robustness-testing.md, "Mutation
// testing (Stryker), now and then").
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const user: MutatorCtx = { userId: 'u', role: 'user', now: 1000 };
const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1000 };

/** An organisation's database in memory with an output `d1`, a room `r1`, a calendar `c2` and a template `t1`, made by an Admin. */
async function org(): Promise<MutationDb> {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const o = { core, rows };
  await runMutation(o, 'createDisplay', { id: 'd1', name: 'Skärm', code: 'abcdefg', kind: 'screen' }, admin);
  await runMutation(o, 'createRoom', { id: 'r1', name: 'Kyrksalen', at: 1 }, admin);
  await runMutation(o, 'createCalendar', { id: 'c2', name: 'Gudstjänster', color: 1, at: 1 }, admin);
  await runMutation(o, 'createTemplate', { id: 't1', name: 'Söndag' }, admin);
  return o;
}

describe('admin-only changes', () => {
  it.each([
    ['createDisplay', { id: 'd2', name: 'Kör', code: 'hjkmnpq', kind: 'public' }],
    ['newDisplayCode', { id: 'd1', code: 'hjkmnpq' }],
    ['renameDisplay', { id: 'd1', name: 'Foajén' }],
    ['deleteDisplay', { id: 'd1' }],
    ['createRoom', { id: 'r2', name: 'Lillsalen', at: 2 }],
    ['renameRoom', { id: 'r1', name: 'Salen', at: 2 }],
    ['updateCalendar', { id: 'c2', name: 'Samlingar', at: 2 }],
    ['moveCalendar', { id: 'c2', to: 0, at: 2 }],
    ['deleteCalendar', { id: 'c2', moveTo: 'calendar', at: 2 }],
    ['setSongLanguage', { lang: 'en' }],
    ['addTranslationLanguage', { lang: 'uk' }],
    ['removeTranslationLanguage', { lang: 'uk' }],
    ['setWatchBible', { lang: 'sv', bibleId: null }],
    ['setBibleLanguage', { id: 'bible:sfb', language: 'sv' }],
    ['setBibleAbbreviation', { id: 'bible:sfb', abbreviation: 'SFB' }],
    ['createTemplate', { id: 't2', name: 'Fredag' }],
    ['updateTemplate', { id: 't1', name: 'Högmässa' }],
    ['restoreTemplate', { id: 't1' }],
    ['purgeTemplate', { id: 't1' }],
  ])('refuses %s to a member', async (name, args) => {
    const o = await org();

    const run = runMutation(o, name, args, user);

    await expect(run).rejects.toMatchObject({ code: 'forbidden' });
  });

  it.each([
    ['newDisplayCode', { id: 'd1', code: 'hjkmnpq' }, [], "SELECT code FROM displays WHERE id = 'd1'", [['hjkmnpq']]],
    ['renameDisplay', { id: 'd1', name: 'Foajén' }, [], "SELECT name FROM displays WHERE id = 'd1'", [['Foajén']]],
    ['deleteDisplay', { id: 'd1' }, [], 'SELECT count(*) FROM displays', [[0]]],
    ['renameRoom', { id: 'r1', name: 'Salen', at: 2 }, [], "SELECT name FROM rooms WHERE id = 'r1'", [['Salen']]],
    ['updateCalendar', { id: 'c2', name: 'Samlingar', at: 2 }, [], "SELECT name FROM calendars WHERE id = 'c2'", [['Samlingar']]],
    ['setSongLanguage', { lang: 'en' }, [], "SELECT value FROM org_settings WHERE id = 'songLanguage'", [['en']]],
    ['addTranslationLanguage', { lang: 'uk' }, [], "SELECT value FROM org_settings WHERE id = 'translationLanguages'", [['["uk"]']]],
    ['updateTemplate', { id: 't1', name: 'Högmässa' }, [], "SELECT name FROM presentations WHERE id = 't1'", [['Högmässa']]],
    ['restoreTemplate', { id: 't1' }, [['trashTemplate', { id: 't1', at: 2 }]], "SELECT deleted_at FROM presentations WHERE id = 't1'", [[null]]],
    ['purgeTemplate', { id: 't1' }, [['trashTemplate', { id: 't1', at: 2 }]], "SELECT count(*) FROM presentations WHERE id = 't1'", [[0]]],
  ] as [string, object, [string, object][], string, unknown[][]][])('lets an Admin run %s', async (name, args, before, sql, expected) => {
    const o = await org();
    for (const [n, a] of before) await runMutation(o, n, a, admin);

    await runMutation(o, name, args, admin);

    expect(o.rows(sql, [])).toEqual(expected);
  });

  it('refuses a member a heading in a template’s running order', async () => {
    const o = await org();

    const run = runMutation(o, 'addHeaderToPresentation', { itemId: 'i1', presentationId: 't1', title: 'Lovsång' }, user);

    await expect(run).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('gives a member a heading in a presentation’s running order', async () => {
    const o = await org();
    await runMutation(o, 'createPresentation', { id: 'p1', name: 'Gudstjänst' }, user);

    await runMutation(o, 'addHeaderToPresentation', { itemId: 'i1', presentationId: 'p1', title: 'Lovsång' }, user);

    expect(o.rows("SELECT title FROM presentation_items WHERE id = 'i1'", [])).toEqual([['Lovsång']]);
  });
});
