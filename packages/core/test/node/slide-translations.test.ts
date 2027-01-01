// What a shown song slide is sent in to a public output besides its own text (slideTranslationsView; spec 04 LIVE-R81),
// and the languages its page offers (songLanguages; LIVE-R80).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { songLanguages, type MutatorArgs, type MutatorCtx, type MutatorName, type PublicTranslation } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';

const admin: MutatorCtx = { userId: 'a', role: 'admin', now: 1_800_000_000_000 };

/** An organisation translating to Ukrainian and Amharic, with a song whose part P1 is in Ukrainian. */
async function org() {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[] = []) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const run = <N extends MutatorName>(name: N, args: MutatorArgs<N>) => runMutation({ core, rows }, name, args, admin);
  const translate = (partId: string, lang: string, content: string, sourceText: string) => run('setPartTranslation', { partId, lang, content, sourceText });
  await run('addTranslationLanguage', { lang: 'uk' });
  await run('addTranslationLanguage', { lang: 'am' });
  await run('createSong', { id: 'S', name: 'Lyktorna' });
  await run('addSongPart', { id: 'P1', songId: 'S', labelText: null, content: 'Lyktorna tänds' });
  await run('addSongPart', { id: 'P2', songId: 'S', labelText: null, content: 'Ett annat' });
  await translate('P1', 'uk', 'Ліхтарі', 'Lyktorna tänds');
  const sent = (key = 'P1', text = 'Lyktorna tänds') => core.view('slideTranslationsView', { key, text }, rows) as Promise<PublicTranslation[]>;
  return { run, translate, sent };
}

describe("a shown slide's translations", () => {
  it("are the part's own, in the order of the languages", async () => {
    const o = await org();
    await o.translate('P1', 'am', 'ፋኖሶች', 'Lyktorna tänds');
    await o.translate('P2', 'uk', 'Інше', 'Ett annat');
    await o.run('removeTranslationLanguage', { lang: 'uk' });
    await o.run('addTranslationLanguage', { lang: 'uk' });

    expect(await o.sent()).toEqual([
      { lang: 'am', text: 'ፋኖሶች' },
      { lang: 'uk', text: 'Ліхтарі' },
    ]);
  });

  it('are the same each time a part comes again in an arrangement', async () => {
    const o = await org();

    expect([await o.sent('P1#2'), await o.sent('P1#13')]).toEqual([await o.sent(), await o.sent()]);
  });

  it('leave out one to be looked over, until someone has said that it goes with the new text', async () => {
    const o = await org();
    const now = 'Lyktorna tänds igen';
    await o.run('updateSongPart', { id: 'P1', content: now });
    const changed = await o.sent('P1', now);
    await o.translate('P1', 'uk', 'Ліхтарі знову', now);
    const corrected = await o.sent('P1', now);

    await o.run('confirmPartTranslation', { partId: 'P1', lang: 'uk', content: 'Ліхтарі знову', sourceText: now });

    expect([changed, corrected, await o.sent('P1', now)]).toEqual([[], [], [{ lang: 'uk', text: 'Ліхтарі знову' }]]);
  });

  it('leave out a language taken out of the list', async () => {
    const o = await org();

    await o.run('removeTranslationLanguage', { lang: 'uk' });

    expect(await o.sent()).toEqual([]);
  });

  it("leave out the songs' own language", async () => {
    const o = await org();

    await o.run('setSongLanguage', { lang: 'uk' });

    expect(await o.sent()).toEqual([]);
  });

  it('are none for a slide without text, or of a part there is not', async () => {
    const o = await org();

    expect([await o.sent('P1', ' \n'), await o.sent('X', 'Lyktorna tänds')]).toEqual([[], []]);
  });
});

describe('the languages a public output offers', () => {
  it.each([
    ['nothing chosen', [], { original: 'sv', translated: [] }],
    ['languages', [['translationLanguages', '["uk","am"]']], { original: 'sv', translated: ['uk', 'am'] }],
    ["the songs' own in the list", [['songLanguage', 'uk'], ['translationLanguages', '["uk","sv"]']], { original: 'uk', translated: ['sv'] }],
    ['what is no setting', [['songLanguage', 'xx'], ['translationLanguages', 'nonsense']], { original: 'sv', translated: [] }],
  ])('are read from the settings: %s', (_what, rows, expected) => {
    expect(songLanguages(rows)).toEqual(expected);
  });
});
