// What a row of a slideshow, an overlay or a theme may hold and when it was changed: its JSON at most
// CUSTOM_LIMITS.bytes, so no row wedges a pull, and a change's time at most the server's clock and CLOCK_AHEAD_MS, so
// a device whose clock runs far ahead does not lock the row against every later change (SYNC-R23).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { blankPage, CLASSIC, CLOCK_AHEAD_MS, CUSTOM_LIMITS, type CustomPage, type MutatorCtx } from '@gp/core';
import { Core, runMutation, type MutationDb, type Rows } from '../../src/core.ts';

const server: MutatorCtx = { userId: 'a', role: 'admin', now: 1_000_000 };
const device: MutatorCtx = { userId: 'a', role: 'admin' };
/** A time a device whose clock is a year ahead gives. */
const farAhead = server.now! + 365 * 24 * 3600_000;

function org(): MutationDb & { query: (sql: string) => unknown[][] } {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  return { core, rows, query: (sql) => rows(sql) as unknown as unknown[][] };
}

const text = (chars: number, id: string) => ({ id, kind: 'text', x: 0, y: 0, w: 100, h: 100, text: 'x'.repeat(chars), size: 40, bold: false, italic: false, align: 'left', color: null });
/** A page of a newer app's element, of about `chars` characters. */
const newerElement = (chars: number, id: string) => ({ id, kind: 'table', x: 0, y: 0, w: 100, h: 100, cells: 'x'.repeat(chars) });
const pageOf = (elements: unknown[]) => ({ ...blankPage(), elements }) as CustomPage;
/** Pages of full texts, past CUSTOM_LIMITS.bytes all together. */
const tooMuch = () => Array.from({ length: Math.ceil(CUSTOM_LIMITS.bytes / (60 * CUSTOM_LIMITS.text)) + 1 }, (_p, p) => pageOf(Array.from({ length: 60 }, (_e, i) => text(CUSTOM_LIMITS.text, `t${p}-${i}`))));

describe('stored rows', () => {
  it('refuses a slideshow whose pages pass CUSTOM_LIMITS.bytes', async () => {
    const o = org();

    await expect(runMutation(o, 'createCustomSlide', { id: 'cs', name: 'Stor', pages: tooMuch(), at: 1 }, server)).rejects.toMatchObject({ code: 'too-large' });
  });

  it('refuses new pages past CUSTOM_LIMITS.bytes for a slideshow there', async () => {
    const o = org();
    await runMutation(o, 'createCustomSlide', { id: 'cs', name: 'Liten', pages: [blankPage()], at: 1 }, server);

    await expect(runMutation(o, 'updateCustomSlide', { id: 'cs', pages: tooMuch(), at: 2 }, server)).rejects.toMatchObject({ code: 'too-large' });
  });

  it('refuses an overlay whose page of newer elements passes CUSTOM_LIMITS.bytes', async () => {
    const o = org();
    const elements = Array.from({ length: CUSTOM_LIMITS.elements }, (_, i) => newerElement(CUSTOM_LIMITS.unknownElement - 200, `n${i}`));

    await expect(runMutation(o, 'createOverlay', { id: 'ov', title: 'Stor', page: pageOf(elements), at: 1 }, server)).rejects.toMatchObject({ code: 'too-large' });
  });

  it("refuses an element of a newer app past CUSTOM_LIMITS.unknownElement as one that does not read", async () => {
    const o = org();

    const made = runMutation(o, 'createOverlay', { id: 'ov', title: 'Stor', page: pageOf([newerElement(CUSTOM_LIMITS.unknownElement, 'n')]), at: 1 }, server);

    await expect(made).rejects.toMatchObject({ code: 'invalid-args' });
  });

  it("keeps a change's time at most the server's clock and CLOCK_AHEAD_MS", async () => {
    const o = org();
    await runMutation(o, 'createCustomSlide', { id: 'cs', name: 'Välkommen', pages: [blankPage()], at: 1 }, server);

    await runMutation(o, 'updateCustomSlide', { id: 'cs', name: 'Från framtiden', at: farAhead }, server);

    expect(o.query("SELECT name_at, updated_at FROM custom_slides WHERE id = 'cs'")).toEqual([[server.now! + CLOCK_AHEAD_MS, server.now! + CLOCK_AHEAD_MS]]);
  });

  it("keeps a new overlay's times at most the server's clock and CLOCK_AHEAD_MS", async () => {
    const o = org();

    await runMutation(o, 'createOverlay', { id: 'ov', title: 'Från framtiden', at: farAhead }, server);

    expect(o.query("SELECT title_at, content_at FROM overlays WHERE id = 'ov'")).toEqual([[server.now! + CLOCK_AHEAD_MS, server.now! + CLOCK_AHEAD_MS]]);
  });

  it("keeps a new theme's times at most the server's clock and CLOCK_AHEAD_MS", async () => {
    const o = org();

    await runMutation(o, 'createTheme', { id: 'th', name: 'Från framtiden', definition: CLASSIC.definition, at: farAhead }, server);

    expect(o.query("SELECT name_at, definition_at FROM themes WHERE id = 'th'")).toEqual([[server.now! + CLOCK_AHEAD_MS, server.now! + CLOCK_AHEAD_MS]]);
  });

  it("keeps a device's own time where no server clock is known", async () => {
    const o = org();
    await runMutation(o, 'createCustomSlide', { id: 'cs', name: 'Välkommen', pages: [blankPage()], at: 1 }, device);

    await runMutation(o, 'updateCustomSlide', { id: 'cs', name: 'Från framtiden', at: farAhead }, device);

    expect(o.query("SELECT name_at FROM custom_slides WHERE id = 'cs'")).toEqual([[farAhead]]);
  });
});
