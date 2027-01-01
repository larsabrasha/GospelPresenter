import { SONG_LANGUAGE_SETTING, songLanguages, TRANSLATION_LANGUAGES_SETTING, WATCH_BIBLES_SETTING, watchBibles, type WatchEvent, type WatchLanguages } from '@gp/core';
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
  if (!languages.translated.length) return {};
  const bibles = withBible(store, [languages.original, ...languages.translated]);
  return { languages: { ...languages, ...(bibles.length ? { bibles } : {}) } };
}

/**
 * Those of `languages` whose chosen Bible the organisation has (LIVE-R84). Only how long a page waits hangs on it, so what
 * cannot be read is none, and the page opens all the same; the look-up that fails too says so in the log (live-bible.ts).
 */
function withBible(store: LiveStore, languages: string[]): string[] {
  try {
    const [row] = store.query('SELECT value FROM org_settings WHERE id = ?', [WATCH_BIBLES_SETTING]) as { value: string }[];
    const chosen = watchBibles(row?.value);
    if (!chosen.size) return [];
    const there = new Set((store.query('SELECT id FROM bibles') as { id: string }[]).map((b) => b.id));
    return languages.filter((lang) => there.has(chosen.get(lang) ?? ''));
  } catch {
    return [];
  }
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
