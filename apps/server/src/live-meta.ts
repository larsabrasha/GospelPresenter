import { SONG_LANGUAGE_SETTING, songLanguages, TRANSLATION_LANGUAGES_SETTING, type WatchEvent, type WatchLanguages } from '@gp/core';
import type { LiveStore } from './live-tables.ts';
import type { OutputViewers } from './live-viewers.ts';

// The first message an output's page gets, before any slide: its names, and the languages its visitor may choose
// between (LIVE-R80).

/**
 * An output's `meta`. A public output's has the songs' language and those they are translated to, where there are any,
 * so the choice is there before the first slide; a screen, which draws what the projector draws, is not told of them.
 */
export function metaEvent(store: LiveStore, names: { orgName: string; outputName: string }, screen: boolean): WatchEvent {
  const plain: WatchEvent = { type: 'meta', orgName: names.orgName, outputName: names.outputName };
  return screen ? plain : { ...plain, ...offered(store) };
}

/** The languages a public output's visitor may choose between, none where the songs are not translated. */
function offered(store: LiveStore): { languages?: WatchLanguages } {
  const rows = store.query('SELECT id, value FROM org_settings WHERE id IN (?, ?)', [SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_SETTING]);
  const languages = songLanguages(rows.map((r) => [r.id, r.value]));
  return languages.translated.length ? { languages } : {};
}

/**
 * Every viewer of the organisation's outputs is told its `meta` again; `publicOnly`, a change that screens have nothing
 * of. The languages are read once, however many phones there are.
 */
export function tellMeta(store: LiveStore, viewers: OutputViewers, orgName: string, publicOnly = false): void {
  const languages = offered(store);
  for (const d of store.query('SELECT id, name FROM displays') as { id: string; name: string }[]) {
    const plain: WatchEvent = { type: 'meta', orgName, outputName: d.name };
    for (const w of viewers.of(d.id)) if (!(publicOnly && w.screen)) w.viewer.send(w.screen ? plain : { ...plain, ...languages });
  }
}
