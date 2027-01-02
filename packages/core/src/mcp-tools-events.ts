// The MCP tools for the calendar (docs/mcp.md; Lars, 2026-12-02): an assistant reads the events, makes one and
// changes what the event's page changes: when, where (the rooms and the place as written), the description, the note,
// who may see it, who does what, a rental's renter, and its presentation. Each read is the calendar's views, each
// change the mutator the page runs, so it is refused where the app refuses it (a rental by anyone but an Admin). The
// templates of events are an Admin's, and wait as the presentation templates do.
import { z } from 'zod';
import { id, LOCALE, pick, tool, type McpToolContext, type Row, type Tool } from './mcp-tool.ts';
import { MutationError } from './mutation.ts';
import type { MutatorName } from './mutator-args.ts';
import { addEventFieldArgs, updateEventArgs } from './mutators/events.ts';
import { setEventRentalArgs } from './mutators/rentals.ts';
import { endDateFrom, endsBeforeStart, keepLength, nextWeekday, type EventWhen } from './calendar.ts';
import { clockIn, dayIn } from './time-zone.ts';
import { calendarListView, calendarsView, eventTemplatesView, eventView, rentalsView, roomClashesView, roomsView, timeZoneView } from './views/calendar.ts';
import { templatesView } from './views/lists.ts';
import type { RunSql } from './views/sql.ts';

// The event's own fields, within the limits the mutators keep (they check them again).
const ev = updateEventArgs.shape;
const date = z.iso.date().describe('YYYY-MM-DD');
const time = ev.time.describe('HH:MM; null for none (all day, with endTime null too).');
const visibility = ev.visibility.describe("'hidden' (Intern: only the organisation's members see it) or 'shown' (Publik: anyone, once the public calendar is on).");
const entries = addEventFieldArgs.shape.entries.describe(
  'Who is in the field, written whole: {text} for a name as typed, or {person, name} for a member, as get_event gives them (keep those as they are).',
);
const keeps = <T extends z.ZodType>(t: T, what: string) => t.describe(`${what}; left out keeps it, null clears it.`);

/** Today on the church's clock, `YYYY-MM-DD`: in its zone, not the server's (docs/planning.md, "Time zone"). */
const today = async (cx: McpToolContext) => dayIn(await timeZoneView({}, cx.sql), cx.now());

/** The day a template's weekday next comes on the church's clock, by the event's `own` start or else the template's, as Ny händelse starts its date; none without a weekday. */
async function templateDay(cx: McpToolContext, t: Row | undefined, own: string | null | undefined): Promise<string | undefined> {
  if (typeof t?.weekday !== 'number') return undefined;
  const start = own !== undefined ? own : typeof t.time === 'string' ? t.time : null;
  return nextWeekday(t.weekday, start, clockIn(await timeZoneView({}, cx.sql), cx.now()));
}

const rentalsOn = async (sql: RunSql) => (await rentalsView({}, sql)) === true;

/** A rental's renter, only while the church has Uthyrning on, as the app shows it. */
const rental = (e: Row, on: boolean) => (on ? { renter: e.renter ?? null, renterContact: e.renterContact ?? null } : {});

const WHEN = ['id', 'title', 'date', 'time', 'endDate', 'endTime', 'where', 'visibility', 'calendarId'];

/** An event, out of the trash and no template, else `not-found`; as the event's page reads it, with its rooms' clashes. */
async function event(sql: RunSql, eventId: string) {
  const e = (await eventView({ id: eventId }, sql)) as (Row & { rooms: Row[]; fields: Row[] }) | null;
  if (!e || e.isTemplate || e.deletedAt !== null) throw new MutationError('not-found', 'no such event');
  const clashes = (await roomClashesView({ eventId }, sql)) as Row[];
  return {
    ...pick(e, [...WHEN, 'place', 'description', 'note', 'presentation']),
    rooms: e.rooms,
    fields: e.fields,
    roomClashes: clashes,
    ...rental(e, await rentalsOn(sql)),
  };
}

/** A change to an event that is there: the mutator, then the event as it is after it. */
async function change(cx: McpToolContext, eventId: string, mutator: MutatorName, args: object) {
  await event(cx.sql, eventId);
  await cx.mutate(mutator, { ...args, at: cx.now() });
  return { event: await event(cx.sql, eventId) };
}

/** The rooms named, each one of the church's, else `not-found` (the mutator would pass over one silently). */
async function requireRooms(sql: RunSql, roomIds: string[]) {
  const known = new Set(((await roomsView({}, sql)) as Row[]).map((r) => r.id));
  const unknown = roomIds.filter((r) => !known.has(r));
  if (unknown.length) throw new MutationError('not-found', `no such room: ${JSON.stringify(unknown)} (list_rooms)`);
}

/** The calendars named, each one of the church's, else `not-found` (the mutator would pass over one silently). */
async function requireCalendars(sql: RunSql, calendarIds: (string | undefined)[]) {
  const known = new Set(((await calendarsView({}, sql)) as Row[]).map((c) => c.id));
  const unknown = calendarIds.filter((c): c is string => c !== undefined && !known.has(c));
  if (unknown.length) throw new MutationError('not-found', `no such calendar: ${JSON.stringify(unknown)} (list_calendars)`);
}

/** The field and the event it is on, which must be one the tools reach. */
async function fieldEvent(sql: RunSql, fieldId: string): Promise<string> {
  const [r] = await sql('SELECT event_id FROM event_fields WHERE id = ?', [fieldId]);
  if (!r) throw new MutationError('not-found', 'no such field');
  return String(r[0]);
}

const text = (v: unknown) => (typeof v === 'string' ? v : null);

/**
 * The end of an event on `day`, its time and its date, as Ny händelse gives them: what is named; else the end of template
 * `t`, moved with a start of the event's own (`keepLength`), none for an event all day; and the day after for an end
 * after midnight.
 */
function endOf(day: string, named: Partial<EventWhen>, t: Row | undefined): { endTime: string | null; endDate: string | null } {
  const own = { date: null, endDate: null, time: text(t?.time), endTime: text(t?.endTime) };
  const start = named.time === undefined ? own.time : named.time;
  const moved = start && own.time ? (keepLength(own, { time: start }).endTime ?? own.endTime) : null;
  const endTime = named.endTime === undefined ? moved : named.endTime;
  const night = named.endTime === undefined && !!own.time && !!own.endTime && own.endTime < own.time;
  return { endTime, endDate: named.endDate ?? endDateFrom(day, start, endTime, night) };
}

/** An end before the start is refused and said, as the app's forms do; an assistant has no field to see it in. */
function requireEndAfterStart(when: EventWhen) {
  if (endsBeforeStart(when)) throw new MutationError('invalid-args', 'the event ends before it starts; an end more than 12 hours after the start, past midnight, needs its endDate');
}

const details = {
  time: time.optional(),
  endDate: keeps(ev.endDate, 'The last day, YYYY-MM-DD, for an event over several days; an end time before the start, at most 12 hours on, is the day after without it'),
  endTime: keeps(ev.endTime, 'HH:MM'),
  place: keeps(ev.place, 'Where it is, as written, beside its rooms ("Annan plats" in the app)'),
  description: keeps(ev.description, 'What it is about'),
  note: keeps(ev.note, 'For those in the organisation only, never shown outside it'),
  visibility: visibility.optional(),
  calendarId: id.optional().describe("The calendar it is in (list_calendars); left out keeps it, or for a new event its template's, else the first."),
};

export const EVENT_TOOLS: Record<string, Tool<z.ZodType>> = {
  list_events: tool({
    kind: 'read',
    description:
      "Lists the calendar's events that have a day from `from` (today if left out) to `to`, the earliest first: when, where, who may see it, " +
      'its calendar, its presentation, the first two fields filled (such as Predikant) and how many fields still miss someone. A query keeps those whose title, ' +
      'place, description, note or fields hold it; calendarIds keeps those in one of these calendars.',
    args: z.object({
      from: date.optional(),
      to: date.optional(),
      query: z.string().trim().min(1).max(200).optional(),
      calendarIds: z.array(id).min(1).max(30).optional().describe('Only the events in these calendars (list_calendars).'),
      limit: z.number().int().min(1).max(500).default(50).describe('At most this many (50 if left out).'),
    }),
    run: async (a, cx) => {
      const from = a.from ?? (await today(cx));
      const query = a.query?.toLocaleLowerCase('sv');
      const on = await rentalsOn(cx.sql);
      // A removed calendar's id holds the one its events went to, as a calendar link's does.
      const now = new Map((await cx.sql('SELECT id, COALESCE(moved_to, id) FROM calendars', [])).map((r) => [String(r[0]), String(r[1])]));
      const wanted = a.calendarIds && new Set(a.calendarIds.map((c) => now.get(c) ?? c));
      const inCalendar = (e: Row) => !wanted || wanted.has(String(e.calendarId));
      return ((await calendarListView({ all: true }, cx.sql)) as Row[])
        .filter((e) => String(e.endDate ?? e.date) >= from && (!a.to || String(e.date) <= a.to) && (!query || String(e.search).includes(query)) && inCalendar(e))
        .slice(0, a.limit)
        .map((e) => ({ ...pick(e, [...WHEN, 'presentation', 'filled', 'missing']), ...rental(e, on) }));
    },
  }),
  get_event: tool({
    kind: 'read',
    description:
      'An event as its page shows it: when, its rooms and place, description, note, who may see it, its fields (who does what) with their ids, ' +
      'its presentation, the other events that take one of its rooms at the same time, and a rental\'s renter.',
    args: z.object({ eventId: id }),
    run: (a, cx) => event(cx.sql, a.eventId),
  }),
  list_rooms: tool({
    kind: 'read',
    description: "Lists the organisation's rooms (Lokaler), which an event takes; an Admin keeps the list in the app.",
    args: z.object({}),
    run: (_a, cx) => roomsView({}, cx.sql),
  }),
  list_calendars: tool({
    kind: 'read',
    description:
      "Lists the organisation's calendars (such as Gudstjänster or Barn och unga) in their order, each with how many events are in it. Every event is in one; " +
      'the first is the one a new event gets when nothing names one. An Admin keeps the list in the app.',
    args: z.object({}),
    run: (_a, cx) => calendarsView({}, cx.sql),
  }),
  list_event_templates: tool({
    kind: 'read',
    description:
      "Lists the templates a new event can start from: their title, weekday (0 Sunday to 6 Saturday, or null), times, place, fields' names and the presentation template their events get.",
    args: z.object({}),
    run: async (_a, cx) => ((await eventTemplatesView({}, cx.sql)) as Row[]).map((e) => pick(e, ['id', 'title', 'weekday', 'time', 'endTime', 'where', 'calendarId', 'fields', 'presentation'])),
  }),
  create_event: tool({
    kind: 'change',
    description:
      'Creates an event in the calendar, as Ny händelse does: from a template (list_event_templates) its fields, rooms and presentation come with it, ' +
      "what is named here winning; a start named without an end keeps the template's length, and a template's weekday gives the date left out " +
      '(its next one, today while its start is still to come). Returns its id and the event.',
    args: z.object({
      title: ev.title.unwrap().min(1),
      date: date.optional().describe("YYYY-MM-DD; may be left out with a template that has a weekday"),
      ...details,
      templateId: id.optional().describe('Start from this event template.'),
      roomIds: z.array(id).max(100).optional().describe('The rooms it takes (list_rooms), in place of the template\'s.'),
    }),
    run: async ({ templateId, roomIds, ...fields }, cx) => {
      if (roomIds) await requireRooms(cx.sql, roomIds);
      await requireCalendars(cx.sql, [fields.calendarId]);
      const t = templateId ? ((await eventTemplatesView({}, cx.sql)) as Row[]).find((x) => x.id === templateId) : undefined;
      // The mutator passes over a template that is not there; an assistant is told.
      if (templateId && !t) throw new MutationError('not-found', 'no such event template');
      const day = fields.date ?? (await templateDay(cx, t, fields.time));
      if (!day) throw new MutationError('invalid-args', 'a date, or a template with a weekday');
      const end = endOf(day, fields, t);
      requireEndAfterStart({ date: day, time: fields.time === undefined ? text(t?.time) : fields.time, ...end });
      const eventId = cx.newId();
      const from = t ? { template: templateId, presentationId: cx.newId() } : {};
      await cx.mutate('createEvent', { id: eventId, ...fields, date: day, ...from, ...end, at: cx.now() });
      if (roomIds) await cx.mutate('setEventRooms', { eventId, roomIds, at: cx.now() });
      return { eventId, event: await event(cx.sql, eventId) };
    },
  }),
  update_event: tool({
    kind: 'change',
    description:
      "Changes an event's title, day, times, place, description, note, who may see it or its calendar. A start moved moves the end as far, past midnight too, unless the end is named too; an end before the start is refused. " +
      'Its presentation follows the title, day, time and place. Answers with the event after it.',
    args: z.object({ eventId: id, title: ev.title, date: date.optional(), ...details }),
    run: async ({ eventId, ...fields }, cx) => {
      await requireCalendars(cx.sql, [fields.calendarId]);
      const named: Partial<EventWhen> = pick(fields, ['date', 'time', 'endDate', 'endTime'].filter((k) => k in fields));
      // Only where the times are changed: an event stored with its end before its start can still get a new title or day.
      if (Object.keys(named).some((k) => k !== 'date')) {
        const e = (await event(cx.sql, eventId)) as Row;
        const was = { date: text(e.date), time: text(e.time), endDate: text(e.endDate), endTime: text(e.endTime) };
        requireEndAfterStart({ ...was, ...keepLength(was, named), ...named });
      }
      return change(cx, eventId, 'updateEvent', { id: eventId, ...fields });
    },
  }),
  set_event_rooms: tool({
    kind: 'change',
    description: 'Sets the rooms an event takes, all of them (an empty list for none). A room taken by another event at the same time is still taken; get_event warns of it.',
    args: z.object({ eventId: id, roomIds: z.array(id).max(100) }),
    run: async (a, cx) => {
      await requireRooms(cx.sql, a.roomIds);
      return change(cx, a.eventId, 'setEventRooms', a);
    },
  }),
  add_event_field: tool({
    kind: 'change',
    description: 'Adds a field last to an event, who does what ("Predikant", "Ljud"), empty or with who is in it. Answers with the event after it.',
    args: z.object({ eventId: id, name: addEventFieldArgs.shape.name, entries: entries.optional() }),
    run: (a, cx) => change(cx, a.eventId, 'addEventField', { id: cx.newId(), ...a }),
  }),
  update_event_field: tool({
    kind: 'change',
    description: "Renames an event's field (get_event gives its id), sets who is in it, or both. Answers with the event after it.",
    args: z.object({ fieldId: id, name: addEventFieldArgs.shape.name.optional(), entries: entries.optional() }),
    run: async ({ fieldId, ...a }, cx) => change(cx, await fieldEvent(cx.sql, fieldId), 'updateEventField', { id: fieldId, ...a }),
  }),
  remove_event_field: tool({
    kind: 'remove',
    description: "Removes a field from an event, and who was in it. It cannot be undone, in the app either: ask the user before removing.",
    args: z.object({ fieldId: id }),
    run: async (a, cx) => change(cx, await fieldEvent(cx.sql, a.fieldId), 'removeEventField', { id: a.fieldId }),
  }),
  set_event_rental: tool({
    kind: 'change',
    description:
      'Makes an event a rental of its room, with who rents it and how to reach them, or (renter null) no rental. Only an Admin, and only while the ' +
      'organisation has Uthyrning on; refused otherwise.',
    args: z.object({
      eventId: id,
      renter: setEventRentalArgs.shape.renter.describe('Who rents it; blank while unnamed; null makes it no rental and takes the contact away.'),
      contact: keeps(setEventRentalArgs.shape.contact.unwrap(), 'How to reach the renter, up to three lines').optional(),
    }),
    run: ({ eventId, ...a }, cx) => change(cx, eventId, 'setEventRental', { id: eventId, ...a }),
  }),
  create_presentation_for_event: tool({
    kind: 'change',
    description:
      "Makes the event's presentation (its running order), empty or from a presentation template (list_templates), named for the event and linked to it: " +
      'its date, time and place follow the event. An event with a presentation keeps it. Returns the event, its presentation\'s id in it.',
    args: z.object({
      eventId: id,
      templateId: id.optional(),
      name: z.string().trim().min(1).max(200).optional().describe("The presentation's name; the event's title if left out."),
    }),
    run: async (a, cx) => {
      const e = (await event(cx.sql, a.eventId)) as Row;
      const name = a.name ?? (String(e.title ?? '').trim() || null);
      if (!name) throw new MutationError('invalid-args', 'the event has no title: give the presentation a name');
      // The mutator makes an empty one in place of a template that is not there; an assistant is told.
      if (a.templateId && !((await templatesView(LOCALE, cx.sql)) as Row[]).some((p) => p.id === a.templateId))
        throw new MutationError('not-found', 'no such presentation template (list_templates)');
      const from = a.templateId ? { template: a.templateId } : {};
      return change(cx, a.eventId, 'createPresentationForEvent', { eventId: a.eventId, presentationId: cx.newId(), name, ...from });
    },
  }),
  link_event_presentation: tool({
    kind: 'change',
    description:
      'Links an event to a presentation that is there (list_presentations), which takes the event\'s date, time and place; null unlinks it, the ' +
      'presentation keeping the date it had. Answers with the event after it.',
    args: z.object({ eventId: id, presentationId: id.nullable() }),
    run: (a, cx) => change(cx, a.eventId, 'linkEventPresentation', a),
  }),
  trash_event: tool({
    kind: 'change',
    description: 'Moves an event to the trash (Papperskorgen), where it can be restored in the app; its presentation stays. Ask the user first.',
    args: z.object({ eventId: id }),
    run: async (a, cx) => {
      await event(cx.sql, a.eventId);
      await cx.mutate('trashEvent', { id: a.eventId, at: cx.now() });
      return { trashed: a.eventId };
    },
  }),
};
