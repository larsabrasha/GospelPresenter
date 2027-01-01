// The Bibles, the themes and the CCLI report (apps/web's Bibler, Teman, the theme editor, CCLI-rapport) (ported back
// from crates/gp-core/src/settings_views.rs, settings_pages.rs).
import { CCLI_COLLECTION_SETTING, DEFAULT_THEME_SETTING } from '../mutation.ts';
import { BUILT_IN_THEMES, CLASSIC, DEFAULT_THEME_ID, type Theme, themeDefinitionSchema } from '../themes.ts';
import type { RunSql } from './sql.ts';
import { readStoredJson } from '../stored-json.ts';
import { bibleLanguage, SONG_LANGUAGE_SETTING, songLanguages, TRANSLATION_LANGUAGES_SETTING, WATCH_BIBLES_SETTING, watchBibles } from '../translations.ts';
import { type Fields, jsNum, jsString, langOf, mapRow, select, sortRows } from './lists-rows.ts';
import { argsOf, idOf } from './serde.ts';

// ------------------------------------------------------------------ themes (themes.rs)

/** A built-in theme as a view hands it out: a copy, so no caller changes the one kept here. */
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * `themeOfRow` [id, name, definition, sort]: an own theme, as every view reads one. A definition that does not read
 * (stored-json.ts, then `themeDefinitionSchema`) looks as Classic, the name kept.
 */
function ownRow(r: unknown[]): Theme {
  const parsed = typeof r[2] === 'string' ? themeDefinitionSchema.safeParse(readStoredJson(r[2])) : undefined;
  const definition = parsed?.success ? parsed.data : copy(CLASSIC.definition);
  // A whole sort past an i64's range is its end, as Rust's `as i64` saturates.
  const sort = typeof r[3] !== 'number' || !Number.isFinite(r[3]) ? 0 : Number.isInteger(r[3]) ? Math.min(2 ** 63, Math.max(-(2 ** 63), r[3])) : r[3];
  return { id: jsString(r[0]), sort, name: jsString(r[1]), description: '', definition };
}

/** The organisation's default theme's id, as stored (null when it has chosen none). */
const defaultThemeId = async (sql: RunSql) => (await sql('SELECT value FROM org_settings WHERE id = ?', [DEFAULT_THEME_SETTING]))[0]?.[0] ?? null;

/** `themeOf`: the theme of a presentation whose theme is `themeId` (null: the organisation's default), else Classic (THEME-R1). */
export async function themeOf(sql: RunSql, themeId: string | null): Promise<Theme> {
  const stored = await defaultThemeId(sql);
  const id = themeId ?? (typeof stored === 'string' ? stored : DEFAULT_THEME_ID);
  const builtIn = BUILT_IN_THEMES.find((t) => t.id === id);
  if (builtIn) return copy(builtIn);
  const [own] = await sql('SELECT id, name, definition, sort FROM themes WHERE id = ?', [id]);
  return own ? ownRow(own) : copy(CLASSIC);
}

const BIBLE: Fields = [['id', 'str'], ['name', 'str'], ['abbreviation', 'str'], ['language', 'opt'], ['verseCount', 'num'], ['contentHash', 'str'], ['stored', 'bool'], ['kept', 'bool'], ['storedBytes', 'num']];

/**
 * `biblesView` {locale}: the translations, whether this device has each one's text and keeps it, and the bytes its text
 * takes here (0 without it; Lars, 2026-12-13), by name in the page's language, then id (`listBibles`). `lang` is its
 * language as the app names it, null where none is set or the app has not that one (BIBLE-R18).
 */
export async function biblesView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const rows = await sql(
    `SELECT b.id, b.name, b.abbreviation, b.language, b.verse_count, b.content_hash,
             EXISTS (SELECT 1 FROM bible_blobs t WHERE t.hash = b.content_hash), EXISTS (SELECT 1 FROM kept_bibles k WHERE k.id = b.id),
             (SELECT COALESCE(SUM(length(CAST(t.chunk AS BLOB))), 0) FROM bible_texts t WHERE t.hash = b.content_hash) FROM bibles b`,
    [],
  );
  return sortRows(langOf(a), rows.map((r) => ({ ...mapRow(r, BIBLE), lang: langOfBible(r[3]) })), [['name', 'name'], ['id', 'id']]);
}

const langOfBible = (language: unknown) => bibleLanguage(typeof language === 'string' ? language : null);

/**
 * `watchBiblesView` {locale}: for each language a guest may read in, the songs' own first, the Bibles in it, by name,
 * and the one chosen, null for none (LIVE-R84). Nothing where there are no languages to choose between (LIVE-R80).
 */
export async function watchBiblesView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const settings = await sql('SELECT id, value FROM org_settings WHERE id IN (?, ?, ?)', [SONG_LANGUAGE_SETTING, TRANSLATION_LANGUAGES_SETTING, WATCH_BIBLES_SETTING]);
  const { original, translated } = songLanguages(settings);
  if (!translated.length) return [];
  const stored = settings.find((r) => r[0] === WATCH_BIBLES_SETTING)?.[1];
  const chosen = watchBibles(typeof stored === 'string' ? stored : null);
  const rows = (await sql('SELECT id, name, language, content_hash FROM bibles', [])).map((r) => ({ id: jsString(r[0]), name: jsString(r[1]), lang: langOfBible(r[2]), contentHash: jsString(r[3]) }));
  const bibles = sortRows(langOf(a), rows, [['name', 'name'], ['id', 'id']]);
  return [original, ...translated].map((lang) => {
    const inIt = bibles.filter((b) => b.lang === lang).map(({ id, name, contentHash }) => ({ id, name, contentHash }));
    return { lang, bibles: inIt, chosen: inIt.find((b) => b.id === chosen.get(lang))?.id ?? null };
  });
}

const ownThemes = async (sql: RunSql) => (await sql('SELECT id, name, definition, sort FROM themes ORDER BY sort, id', [])).map(ownRow);

/** `ownThemesView`: the organisation's own themes in the order they were made (`ownThemes`). */
export const ownThemesView = async (args: unknown, sql: RunSql) => (argsOf(args), ownThemes(sql));

/** `ownThemeView` {id}: an own theme to edit and when it was last saved, null when there is none (`getOwnTheme`). */
export async function ownThemeView(args: unknown, sql: RunSql) {
  const id = idOf(argsOf(args), 'id');
  const [r] = await sql('SELECT id, name, definition, sort, updated_at FROM themes WHERE id = ?', [id]);
  return r ? { theme: ownRow(r), updatedAt: jsNum(r[4]) } : null;
}

/** `defaultThemeIdView`: the organisation's default theme's id, null when it has chosen none (`orgDefaultThemeId`). */
export const defaultThemeIdView = async (args: unknown, sql: RunSql) => (argsOf(args), defaultThemeId(sql));

const CCLI: Fields = [['id', 'str'], ['songId', 'str'], ['songName', 'str'], ['ccli', 'str'], ['presentationId', 'str'], ['presentationName', 'str'], ['date', 'str'], ['reportedAt', 'opt']];

/** `ccliReportView` {locale}: {entries newest day first, then by presentation and song name in the page's language (SONG-R52), whether collection is on (SONG-R49: only "true" is)}. */
export async function ccliReportView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const entries = sortRows(langOf(a), await select(sql, CCLI, 'ccli_entries ORDER BY date DESC'), [['desc', 'date'], ['name', 'presentationName'], ['id', 'presentationId'], ['name', 'songName']]);
  const [on] = await sql('SELECT value FROM org_settings WHERE id = ?', [CCLI_COLLECTION_SETTING]);
  return { entries, on: on?.[0] === 'true' };
}
