// The calendar's views (docs/planning.md): Kalender's Lista and Tabell, an event's page, the templates, what typing in a
// field offers, a person's coming events, and the event a presentation is linked to. Worked out once for every shell.
import { entriesOf, entryText, isMissing, type FieldEntry } from '../calendar.ts';
import { MutationError, RENTALS_SETTING } from '../mutation.ts';
import { TIME_ZONE_SETTING, timeZoneOf } from '../time-zone.ts';
import { argsOf, idOf, isObj, type Obj } from './serde.ts';
import type { RunSql } from './sql.ts';
import { inOrder, subscribedRows } from './calendar-subscriptions.ts';

/** An event's rooms (docs/planning.md, "Rooms"), by name, as a JSON array of {id, name}. */
const ROOMS = `(SELECT json_group_array(json_object('id', id, 'name', name)) FROM (SELECT r.id, r.name FROM event_rooms er
  JOIN rooms r ON r.id = er.room_id WHERE er.event_id = e.id ORDER BY r.name, r.id))`;
/**
 * An event's calendar (docs/calendars.md): the one it names, or the one that went to when removed; none, or
 * one not there, the church's first.
 */
const CALENDAR = `COALESCE((SELECT COALESCE(c.moved_to, c.id) FROM calendars c WHERE c.id = e.calendar_id),
  (SELECT c.id FROM calendars c WHERE c.moved_to IS NULL ORDER BY c.sort, c.id LIMIT 1))`;
const EVENT_COLUMNS = `e.id, e.title, e.date, e.time, e.end_date, e.end_time, e.place, e.description, e.note, e.visibility, e.presentation_id, e.updated_at, ${ROOMS}, e.renter, e.renter_contact, e.weekday, ${CALENDAR}`;
/** The linked presentation's name, when it is there and out of the trash. */
const PRESENTATION_NAME = '(SELECT p.name FROM presentations p WHERE p.id = e.presentation_id AND p.deleted_at IS NULL)';

/** A JSON array of rooms as `ROOMS` gives it; one that does not read, none. */
function roomsOf(json: unknown): { id: string; name: string }[] {
  try {
    const v: unknown = typeof json === 'string' ? JSON.parse(json) : [];
    return Array.isArray(v) ? v.filter((x): x is { id: string; name: string } => isObj(x) && typeof x.id === 'string' && typeof x.name === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * An event's row: its fields as the shells name them, its rooms, `where` (the rooms' names and then its place as
 * written, the one text to show), its presentation, if it is there, and its renter (a rental's; docs/planning.md,
 * "Rentals"), which the shells show only while the church has rentals on, a template's weekday, and its calendar.
 */
function eventRow(r: unknown[]) {
  const [id, title, date, time, endDate, endTime, place, description, note, visibility, presentationId, updatedAt, roomsJson, renter, renterContact, weekday, calendarId, presentationName] = r;
  const presentation = presentationId && typeof presentationName === 'string' ? { id: presentationId, name: presentationName } : null;
  const rooms = roomsOf(roomsJson);
  const where = [...rooms.map((x) => x.name), place].filter(Boolean).join(', ') || null;
  return { id, title, date, time, endDate, endTime, place, rooms, where, description, note, visibility, presentation, updatedAt, renter: renter ?? null, renterContact: renterContact ?? null, weekday: typeof weekday === 'number' ? weekday : null, calendarId: typeof calendarId === 'string' ? calendarId : null };
}

type Field = { id: string; eventId: string; name: string; entries: FieldEntry[] };

/** The fields by the event they are on (Map.groupBy, which older Safari lacks). */
function byEventId(fields: Field[], key: (f: Field) => string): Map<string, Field[]> {
  const m = new Map<string, Field[]>();
  for (const f of fields) m.set(key(f), [...(m.get(key(f)) ?? []), f]);
  return m;
}

/** The fields of the events `ids`, in each event's order. */
async function fieldsOf(sql: RunSql, where: string, params: unknown[]): Promise<Field[]> {
  const rows = await sql(`SELECT f.id, f.event_id, f.name, f.entries FROM event_fields f JOIN events e ON e.id = f.event_id WHERE ${where} ORDER BY f.event_id, f.sort, f.id`, params);
  return rows.map((r) => ({ id: String(r[0]), eventId: String(r[1]), name: String(r[2]), entries: entriesOf(r[3]) }));
}

/**
 * Which days a view asks for (`days`, over `e.date` and `e.end_date`, which a subscribed calendar's events have too) and
 * in what order; `today` (`YYYY-MM-DD`) and whether the past is asked for: coming events from today on, the past newest first.
 */
type When = { days: string; order: string; params: unknown[]; past: boolean };

function when(a: Obj): When {
  const order = "e.date, COALESCE(e.time, ''), e.title";
  // A month, `YYYY-MM`, past or coming: Kalender's (`calendarMonthEventsView`).
  if (typeof a.month === 'string') {
    if (!/^\d{4}-\d{2}$/.test(a.month)) throw new MutationError('invalid-args', 'month');
    return { days: 'substr(e.date, 1, 7) = ?', order, params: [a.month], past: false };
  }
  // A week from its Monday, `YYYY-MM-DD`: the start page's Vecka, each event that has a day in it (Lars, 2026-11-30).
  if (typeof a.week === 'string') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.week)) throw new MutationError('invalid-args', 'week');
    return { days: "e.date <= date(?, '+6 days') AND COALESCE(e.end_date, e.date) >= ?", order, params: [a.week, a.week], past: false };
  }
  // Every event, past or coming, oldest first: what a search on the start page looks through.
  if (a.all === true) return { days: '1 = 1', order, params: [], past: false };
  const today = a.today;
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new MutationError('invalid-args', 'today');
  const past = a.past === true;
  return {
    days: past ? 'COALESCE(e.end_date, e.date) < ?' : 'COALESCE(e.end_date, e.date) >= ?',
    order: past ? 'e.date DESC, e.time DESC, e.title' : order,
    params: [today],
    past,
  };
}

/** The church's own events of a `When`: out of the trash, not the templates. */
const OWN = 'e.is_template = 0 AND e.deleted_at IS NULL';

/** The events `args` asks for (`when`), each with its fields in order and the facets the filters read. */
export async function eventsAndFields(sql: RunSql, args: unknown) {
  const a = argsOf(args);
  const w = when(a);
  const where = `${OWN} AND ${w.days}`;
  const rows = (await sql(`SELECT ${EVENT_COLUMNS}, ${PRESENTATION_NAME} FROM events e WHERE ${where} ORDER BY ${w.order}`, w.params)).map(eventRow);
  const fields = await fieldsOf(sql, where, w.params);
  const byEvent = byEventId(fields, (f) => f.eventId);
  const rentals = await rentalsView({}, sql);
  const own = rows.map((e) => {
    const of = byEvent.get(String(e.id)) ?? [];
    return { e: { ...e, ...facets(e, of, rentals) }, fields: of };
  });
  // The subscribed calendars' events, only where asked for: the start page's Lista, Tabell and Vecka (docs/calendars.md).
  if (a.subscribed !== true) return own;
  const theirs = (await subscribedRows(sql, w.days, w.order, w.params)).map((e) => ({ e, fields: [] as Field[] }));
  return theirs.length ? inOrder([...own, ...theirs], w.past) : own;
}

/**
 * What the start page's filters read (docs/planning.md, "One list"): the members in an event's fields, for Mina, and
 * its words, lower case, for the search: its title, place, description and note, what its fields say, and a rental's
 * renter while the church has Uthyrning on (off, nothing of it shows).
 */
function facets(e: ReturnType<typeof eventRow>, fields: Field[], rentals: boolean) {
  const entries = fields.flatMap((f) => f.entries);
  const persons = [...new Set(entries.flatMap((x) => ('person' in x ? [x.person] : [])))];
  const words = [e.title, e.where, e.description, e.note, rentals ? e.renter : null, ...entries.map(entryText)].filter((w) => typeof w === 'string' && w);
  return { persons, search: words.join(' ').toLocaleLowerCase('sv') };
}

/**
 * `calendarListView` {today, past?}, {month}, {week} or {all}: Lista, Kalender's month, Vecka or a search's (the start page's,
 * docs/planning.md): each event with the first two fields that hold something (their name and what they say), how many
 * are missing someone, its members and its words for the filters.
 */
export async function calendarListView(args: unknown, sql: RunSql) {
  return (await eventsAndFields(sql, args)).map(({ e, fields }) => ({
    ...e,
    filled: fields
      .filter((f) => !isMissing(f.entries))
      .slice(0, 2)
      .map((f) => ({ name: f.name, text: f.entries.map(entryText).join(', ') })),
    missing: fields.filter((f) => isMissing(f.entries)).length,
  }));
}

/**
 * `calendarTableView` {today, past?}, {month} or {all}: Tabell: a column per field name among the events, those of the
 * event templates first, in the templates' order (by title, as Mallar lists them) and each template's (Lars, 2026-12-08:
 * the order the events first came in changed as they passed), then the rest in the order they first come; and each
 * event's cells by name (the field's id and entries; no cell where the event has no field of that name).
 */
export async function calendarTableView(args: unknown, sql: RunSql) {
  const all = await eventsAndFields(sql, args);
  const used = new Set(all.flatMap(({ fields }) => fields.map((f) => f.name)));
  const templates = await sql('SELECT f.name FROM event_fields f JOIN events e ON e.id = f.event_id WHERE e.is_template = 1 AND e.deleted_at IS NULL ORDER BY e.title, e.id, f.sort, f.id', []);
  const columns = [...new Set([...templates.map((r) => String(r[0])).filter((name) => used.has(name)), ...used])];
  const rows = all.map(({ e, fields }) => ({
    ...e,
    missing: fields.filter((f) => isMissing(f.entries)).length,
    cells: Object.fromEntries(fields.map((f) => [f.name, { id: f.id, entries: f.entries }])),
  }));
  return { columns, rows };
}

/** `eventView` {id}: an event's or a template's page: it, its fields in order, its presentation's name and items. */
export async function eventView(args: unknown, sql: RunSql) {
  const eventId = idOf(argsOf(args), 'id');
  const [r] = await sql(`SELECT ${EVENT_COLUMNS}, ${PRESENTATION_NAME}, e.is_template, e.deleted_at FROM events e WHERE e.id = ?`, [eventId]);
  if (!r) return null;
  const e = eventRow(r);
  const fields = (await fieldsOf(sql, 'e.id = ?', [eventId])).map(({ id, name, entries }) => ({ id, name, entries }));
  const items = e.presentation ? Number((await sql('SELECT count(*) FROM presentation_items WHERE presentation_id = ?', [e.presentation.id]))[0]?.[0] ?? 0) : 0;
  // The two columns after the event's and its presentation's name, the last of the row.
  const [isTemplate, deletedAt] = r.slice(-2);
  return { ...e, presentation: e.presentation ? { ...e.presentation, items } : null, isTemplate: Boolean(isTemplate), deletedAt: deletedAt ?? null, fields };
}

/** `eventHistoryView` {id}: an event's versions, newest first, each whose change it was kept before, when, and its JSON. */
export async function eventHistoryView(args: unknown, sql: RunSql) {
  return versionsOf(sql, 'event_versions', 'event_id', idOf(argsOf(args), 'id'));
}

/** `presentationHistoryView` {id}: the same for a presentation (docs/planning.md, "History"). */
export async function presentationHistoryView(args: unknown, sql: RunSql) {
  return versionsOf(sql, 'presentation_versions', 'presentation_id', idOf(argsOf(args), 'id'));
}

async function versionsOf(sql: RunSql, table: 'event_versions' | 'presentation_versions', owner: 'event_id' | 'presentation_id', ownerId: string) {
  const rows = await sql(`SELECT id, user_id, created_at, data FROM ${table} WHERE ${owner} = ? ORDER BY created_at DESC, id DESC`, [ownerId]);
  return rows.map(([id, userId, createdAt, data]) => ({ id: String(id), userId: String(userId), createdAt: Number(createdAt), data: String(data) }));
}

/**
 * `eventTemplatesView`: the templates out of the trash, by title, each with its fields' names and the presentation
 * template its events get their presentation from (when there and out of the trash), for Ny händelse and Mallar.
 */
export async function eventTemplatesView(args: unknown, sql: RunSql) {
  argsOf(args);
  const where = 'e.is_template = 1 AND e.deleted_at IS NULL';
  const rows = (await sql(`SELECT ${EVENT_COLUMNS}, ${PRESENTATION_NAME} FROM events e WHERE ${where} ORDER BY e.title, e.id`, [])).map(eventRow);
  const byEvent = byEventId(await fieldsOf(sql, where, []), (f) => f.eventId);
  return rows.map((e) => ({ ...e, fields: (byEvent.get(String(e.id)) ?? []).map((f) => f.name) }));
}

/** The distinct texts of a column, most used first, then alphabetical. */
async function distinct(sql: RunSql, query: string): Promise<string[]> {
  return (await sql(`SELECT v FROM (${query}) WHERE v IS NOT NULL AND v <> '' GROUP BY v ORDER BY count(*) DESC, v`, [])).map((r) => String(r[0]));
}

/**
 * `eventSuggestionsView`: what typing offers: the titles and places written before, the field names, and by field name
 * the texts written in fields of that name (persons are offered from the members, not here).
 */
export async function eventSuggestionsView(args: unknown, sql: RunSql) {
  argsOf(args);
  const live = 'deleted_at IS NULL';
  const texts: Record<string, string[]> = {};
  const counts = new Map<string, Map<string, number>>();
  for (const [name, json] of await sql(`SELECT f.name, f.entries FROM event_fields f JOIN events e ON e.id = f.event_id WHERE e.${live}`, [])) {
    const m = counts.get(String(name)) ?? new Map<string, number>();
    for (const e of entriesOf(json)) if ('text' in e) m.set(e.text, (m.get(e.text) ?? 0) + 1);
    counts.set(String(name), m);
  }
  for (const [name, m] of counts) texts[name] = [...m].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv')).map(([t]) => t);
  return {
    titles: await distinct(sql, `SELECT title AS v FROM events WHERE ${live} AND is_template = 0`),
    places: await distinct(sql, `SELECT place AS v FROM events WHERE ${live}`),
    // Most recently used first: a template brings the usual roles, so what is added by hand is an occasional one
    // (a choir once a month), which the last date finds better than a count. Templates have no date and come last.
    fieldNames: (await sql(`SELECT f.name FROM event_fields f JOIN events e ON e.id = f.event_id WHERE e.${live} AND f.name <> '' GROUP BY f.name ORDER BY max(e.date) DESC, f.name`, [])).map((r) => String(r[0])),
    texts,
  };
}

/** `personEventsView` {person, today}: a member's coming events and the fields they are in, for the person's view. */
export async function personEventsView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const person = idOf(a, 'person');
  return (await eventsAndFields(sql, { today: a.today }))
    .map(({ e, fields }) => ({ ...e, fields: fields.filter((f) => f.entries.some((x) => 'person' in x && x.person === person)).map((f) => f.name) }))
    .filter((e) => e.fields.length > 0);
}

/** `presentationEventView` {presentationId}: the event a presentation is linked to (out of the trash), or null. */
export async function presentationEventView(args: unknown, sql: RunSql) {
  const presentationId = idOf(argsOf(args), 'presentationId');
  const [r] = await sql(`SELECT ${EVENT_COLUMNS}, NULL FROM events e WHERE e.presentation_id = ? AND e.is_template = 0 AND e.deleted_at IS NULL`, [presentationId]);
  return r ? eventRow(r) : null;
}

/** `rentalsView`: whether the church has Uthyrning on, the experiment a Superadmin turns on (docs/planning.md, "Rentals"). */
export async function rentalsView(args: unknown, sql: RunSql) {
  argsOf(args);
  const [r] = await sql('SELECT value FROM org_settings WHERE id = ?', [RENTALS_SETTING]);
  return r?.[0] === 'on';
}

/** `timeZoneView`: the church's IANA zone, the default while it has chosen none (docs/planning.md, "Time zone"). */
export async function timeZoneView(args: unknown, sql: RunSql) {
  argsOf(args);
  const [r] = await sql('SELECT value FROM org_settings WHERE id = ?', [TIME_ZONE_SETTING]);
  return timeZoneOf(r?.[0]);
}

/** `roomsView`: the church's rooms by name (docs/planning.md, "Rooms"), for Lokaler and an event's place. */
export async function roomsView(args: unknown, sql: RunSql) {
  argsOf(args);
  const rows = await sql('SELECT id, name FROM rooms', []);
  return rows.map((r) => ({ id: String(r[0]), name: String(r[1]) })).toSorted((a, b) => a.name.localeCompare(b.name, 'sv') || (a.id < b.id ? -1 : 1));
}

/**
 * `eventCountsView` {today}: how many of the church's events are coming and how many past, and how many of its
 * subscribed calendars' are coming, counted, not read (the start page's empty: holidays alone are a list to show).
 */
export async function eventCountsView(args: unknown, sql: RunSql) {
  const a = argsOf(args);
  const ahead = when({ today: a.today });
  const count = async (q: string, p: unknown[]) => Number((await sql(q, p))[0]?.[0] ?? 0);
  const [coming, past, subscribed] = await Promise.all([
    count(`SELECT count(*) FROM events e WHERE ${OWN} AND ${ahead.days}`, ahead.params),
    ((w) => count(`SELECT count(*) FROM events e WHERE ${OWN} AND ${w.days}`, w.params))(when({ today: a.today, past: true })),
    count(`SELECT count(*) FROM subscribed_events e WHERE ${ahead.days}`, ahead.params),
  ]);
  return { coming, past, subscribed };
}

/**
 * `calendarsView`: the church's calendars in their order (docs/calendars.md), each with its colour and how
 * many events are in it (out of the trash, not the templates), for Kalendrar, an event's calendar and the filters. The
 * calendar's parts of the app show only while there are two or more.
 */
export async function calendarsView(args: unknown, sql: RunSql) {
  argsOf(args);
  const counts = new Map(
    (await sql(`SELECT ${CALENDAR} AS c, count(*) FROM events e WHERE e.is_template = 0 AND e.deleted_at IS NULL GROUP BY c`, [])).map((r) => [String(r[0]), Number(r[1])]),
  );
  const rows = await sql('SELECT id, name, color FROM calendars WHERE moved_to IS NULL ORDER BY sort, id', []);
  return rows.map(([id, name, color]) => ({ id: String(id), name: String(name), color: Number(color), events: counts.get(String(id)) ?? 0 }));
}

const minutes = (hhmm: unknown) => (typeof hhmm === 'string' && /^\d{2}:\d{2}/.test(hhmm) ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);
const dayOf = (iso: unknown) => (typeof iso === 'string' ? Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000 : 0);

/**
 * When an event holds its rooms, in minutes: from its start (the day's beginning when all day) to its end (its end time;
 * a start with no end an hour; all day the whole of its last day).
 */
function span(date: unknown, time: unknown, endDate: unknown, endTime: unknown): [number, number] {
  const start = dayOf(date) * 1440 + (minutes(time) ?? 0);
  const endMinutes = minutes(endTime) ?? (minutes(time) !== null && !endDate ? (minutes(time) ?? 0) + 60 : 1440);
  const end = dayOf(endDate ?? date) * 1440 + endMinutes;
  return [start, end > start ? end : start + 60];
}

/**
 * `roomClashesView` {eventId}: the other events, out of the trash, that take one of its rooms while it does (Lars,
 * 2026-11-29: a warning, saving all the same), by room: the room's name and the other event's title and times.
 */
export async function roomClashesView(args: unknown, sql: RunSql) {
  const eventId = idOf(argsOf(args), 'eventId');
  const [own] = await sql('SELECT date, time, end_date, end_time, is_template FROM events WHERE id = ? AND deleted_at IS NULL', [eventId]);
  if (!own || own[4] || typeof own[0] !== 'string') return [];
  const [from, to] = span(own[0], own[1], own[2], own[3]);
  const rows = await sql(
    `SELECT r.name, e.id, e.title, e.date, e.time, e.end_date, e.end_time FROM event_rooms er JOIN events e ON e.id = er.event_id
     JOIN rooms r ON r.id = er.room_id WHERE er.room_id IN (SELECT room_id FROM event_rooms WHERE event_id = ?) AND e.id <> ?
     AND e.is_template = 0 AND e.deleted_at IS NULL AND e.date <= ? AND COALESCE(e.end_date, e.date) >= ? ORDER BY r.name, e.date, e.time`,
    [eventId, eventId, own[2] ?? own[0], own[0]],
  );
  return rows
    .filter((r) => {
      const [start, end] = span(r[3], r[4], r[5], r[6]);
      return start < to && from < end;
    })
    .map((r) => ({ room: String(r[0]), eventId: String(r[1]), title: String(r[2] ?? ''), date: r[3], time: r[4] ?? null, endDate: r[5] ?? null, endTime: r[6] ?? null }));
}
