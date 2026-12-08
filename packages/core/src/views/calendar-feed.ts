// A calendar feed (docs/planning.md, "Calendar feeds"): the church's events as iCal, for a member's own link (every
// event, or the ones they are in) or for the church's public link (the events that are Publik, and only what may be
// shown outside the church).
import { CALENDAR_FEED_SCOPES } from '../calendar-feeds.ts';
import { entryText } from '../calendar.ts';
import { icsText, type IcsEvent } from '../ics.ts';
import { MutationError } from '../mutation.ts';
import { eventsAndFields, rentalsView, timeZoneView } from './calendar.ts';
import { argsOf, filled } from './serde.ts';
import type { RunSql } from './sql.ts';

/** How far back a feed reaches, as the old app's did (AUTH-R15): a calendar keeps last month's events. */
const LOOKBACK_DAYS = 30;

const TEXTS = {
  sv: {
    mine: 'mina',
    fields: 'Medverkande',
    program: 'Program',
    note: 'Anteckning',
    rental: 'Uthyrning',
    renter: 'Hyresgäst',
    item: { song: 'Sång', bible: 'Bibeltext', image: 'Bild', audio: 'Ljud', video: 'Video', custom: 'Bildspel', header: 'Rubrik' },
  },
  en: {
    mine: 'mine',
    fields: 'Participants',
    program: 'Programme',
    note: 'Note',
    rental: 'Rental',
    renter: 'Renter',
    item: { song: 'Song', bible: 'Bible text', image: 'Picture', audio: 'Audio', video: 'Video', custom: 'Slideshow', header: 'Heading' },
  },
} as const;
type Texts = (typeof TEXTS)[keyof typeof TEXTS];

/** An item of the running order by its kind, as the old app's feed marked them. */
const ICONS: Record<string, string> = { song: '🎵', bible: '📖', image: '🖼️', audio: '🔊', video: '🎬', custom: '📊' };

/** A running order's lines: each item's mark and title, a heading set apart by dashes. */
function programLines(items: { type: string; title: string }[], texts: Texts): string[] {
  return items.map(({ type, title }) => {
    const name = title.trim() || (texts.item[type as keyof Texts['item']] ?? type);
    return type === 'header' ? `— ${name} —` : `${ICONS[type] ?? '•'} ${name}`;
  });
}

/** The presentations' running orders, by presentation, of the events from `from` on. */
async function programs(sql: RunSql, from: string): Promise<Map<string, { type: string; title: string }[]>> {
  const rows = await sql(
    `SELECT i.presentation_id, i.type, i.title FROM presentation_items i JOIN events e ON e.presentation_id = i.presentation_id
     WHERE e.is_template = 0 AND e.deleted_at IS NULL AND COALESCE(e.end_date, e.date) >= ? ORDER BY i.presentation_id, i.sort, i.id`,
    [from],
  );
  const out = new Map<string, { type: string; title: string }[]>();
  for (const [id, type, title] of rows) out.set(String(id), [...(out.get(String(id)) ?? []), { type: String(type), title: String(title ?? '') }]);
  return out;
}

/**
 * The church's calendars by id, their names (each removed one by the name of the one its events went to), and which
 * are asked for: `chosen` null for all, else the ones named as they are now (docs/calendars.md).
 */
async function calendarsOf(sql: RunSql, chosen: unknown) {
  const rows = await sql('SELECT id, name, moved_to FROM calendars', []);
  const live = new Map(rows.filter((r) => r[2] === null).map((r) => [String(r[0]), String(r[1])]));
  const now = new Map(rows.map((r) => [String(r[0]), r[2] === null ? String(r[0]) : String(r[2])]));
  if (chosen !== null && chosen !== undefined && !(Array.isArray(chosen) && chosen.every((c) => typeof c === 'string'))) throw new MutationError('invalid-args', 'calendars');
  const wanted = Array.isArray(chosen) ? new Set(chosen.flatMap((c: string) => now.get(c) ?? [])) : null;
  return { names: live, wanted };
}

/** A part of a description: its heading and lines, or nothing when it has no lines. */
const part = (heading: string, lines: string[]) => (lines.length ? [`${heading}:\n${lines.join('\n')}`] : []);

/**
 * `calendarFeedView` {scope, userId?, orgName, language?, baseUrl?, now}: the feed as iCal text. `public`: the events
 * that are Publik, with their title, time, place and description only, never a field, a note, a renter or a link into
 * the app. `all` and `mine` (a member's own link: what they see signed in, `mine` only the events where a field holds
 * `userId` as a person): the description, then who takes part, the running order, the note, a rental's renter while
 * the church has Uthyrning on, and the event's address in the app under `baseUrl`. `calendars`: the ids of the
 * calendars it holds, null or none for all (docs/calendars.md). Past events from 30 days back.
 */
export async function calendarFeedView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const scope = a.scope;
  if (scope !== 'public' && !CALENDAR_FEED_SCOPES.includes(scope as never)) throw new MutationError('invalid-args', 'scope');
  if (scope === 'mine' && !filled(a.userId)) throw new MutationError('invalid-args', 'userId');
  if (typeof a.now !== 'number' || !filled(a.orgName)) throw new MutationError('invalid-args', 'now');
  const texts = TEXTS[a.language === 'en' ? 'en' : 'sv'];
  const baseUrl = filled(a.baseUrl) ? a.baseUrl.replace(/\/+$/, '') : null;
  const from = new Date(a.now - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const calendars = await calendarsOf(sql, a.calendars);
  const all = (await eventsAndFields(sql, { today: from })).filter(
    ({ e }) =>
      (scope === 'public' ? e.visibility === 'shown' : scope === 'all' || e.persons.includes(a.userId as string)) &&
      (!calendars.wanted || (e.calendarId !== null && calendars.wanted.has(e.calendarId))),
  );
  const member = scope !== 'public';
  const items = member ? await programs(sql, from) : new Map<string, { type: string; title: string }[]>();
  const rentals = member && (await rentalsView({}, sql));
  const events = all.map(({ e, fields }): IcsEvent => {
    const id = String(e.id);
    const url = member && baseUrl ? `${baseUrl}/calendar/${encodeURIComponent(id)}` : null;
    const description = typeof e.description === 'string' ? e.description.trim() : '';
    const presentationId = e.presentation ? String(e.presentation.id) : null;
    const parts = member
      ? [
          ...(description ? [description] : []),
          ...part(texts.fields, fields.map((f) => `${f.name}: ${f.entries.map(entryText).join(', ') || '–'}`)),
          ...part(texts.program, programLines((presentationId && items.get(presentationId)) || [], texts)),
          ...part(texts.note, typeof e.note === 'string' && e.note.trim() ? [e.note.trim()] : []),
          ...part(texts.rental, rentals && e.renter !== null ? [`${texts.renter}: ${String(e.renter).trim() || '–'}`, ...(e.renterContact ? [String(e.renterContact).trim()] : [])] : []),
          ...(url ? [url] : []),
        ]
      : description
        ? [description]
        : [];
    return {
      uid: `event-${id}@gospelpresenter`,
      title: String(e.title ?? ''),
      date: String(e.date),
      time: typeof e.time === 'string' ? e.time : null,
      endDate: typeof e.endDate === 'string' ? e.endDate : null,
      endTime: typeof e.endTime === 'string' ? e.endTime : null,
      location: typeof e.where === 'string' ? e.where : null,
      description: parts.join('\n\n') || null,
      url,
      updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : null,
      // A church with one calendar shows nothing of calendars, its feeds neither.
      category: calendars.names.size > 1 && e.calendarId ? (calendars.names.get(e.calendarId) ?? null) : null,
    };
  });
  const name = scope === 'mine' ? `${a.orgName} (${texts.mine})` : a.orgName;
  return icsText({ name, timeZone: await timeZoneView({}, sql), events, now: a.now });
}
