// The calendar's rules that every end shares (docs/planning.md): what a field holds, who may see an event outside the
// church, and the limits the mutators keep.

/**
 * Who may see an event outside the church: no one, or its title, time, place and description (Visa publikt, a switch;
 * Lars, 2026-11-30: `busy`, the time and place only with a word, was hard to explain and is gone since schema 32).
 */
export const VISIBILITIES = ['hidden', 'shown'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/**
 * The date a template's `weekday` (0 Sunday to 6 Saturday) next comes, seen from `now`, a clock's `YYYY-MM-DDTHH:MM`:
 * today when it is today and the template's `time` has not passed yet (or it has none), else a week on (spec 03,
 * "Template"). A presentation template's date and an event template's, in the app and through MCP.
 */
export function nextWeekday(weekday: number, time: string | null, now: string): string {
  const today = Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1, Number(now.slice(8, 10)));
  let days = (weekday - new Date(today).getUTCDay() + 7) % 7;
  if (days === 0 && time !== null && now.slice(11, 16) >= time) days = 7;
  return new Date(today + days * 86_400_000).toISOString().slice(0, 10);
}

/** One name in a field: text as typed, or a member of the organisation, with their name as it was when picked. */
export type FieldEntry = { text: string } | { person: string; name: string };

/** The calendar's limits: events (templates and the trash not counted), a field's characters and entries, an import's rows. */
export const EVENT_LIMITS = {
  events: 5000,
  templates: 50,
  fieldsPerEvent: 30,
  entriesPerField: 20,
  fieldName: 50,
  entry: 200,
  title: 200,
  note: 5000,
  renter: 200,
  renterContact: 1000,
  importAtOnce: 1000,
  rooms: 100,
  roomName: 100,
  calendars: 30,
  calendarName: 100,
  /** The colours a calendar may have, 0 to this less one: the palette Vecka draws with. */
  calendarColors: 8,
  /** Calendars subscribed to (docs/calendars.md, "Subscriptions"), and the length of one's address. */
  subscriptions: 10,
  subscriptionUrl: 2000,
} as const;

/** What an entry says: its text, or the person's name. */
export const entryText = (e: FieldEntry): string => ('person' in e ? e.name : e.text);

/** A field's entries as stored (JSON), those that do not read left out. */
export function entriesOf(json: unknown): FieldEntry[] {
  let v: unknown;
  try {
    v = typeof json === 'string' ? JSON.parse(json) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  const isEntry = (e: Record<string, unknown>) => typeof e.text === 'string' || (typeof e.person === 'string' && typeof e.name === 'string');
  return v.filter((e): e is FieldEntry => typeof e === 'object' && e !== null && isEntry(e as Record<string, unknown>));
}

/** Whether a field still needs someone: nothing is in it (docs/planning.md, "Missing"). */
export const isMissing = (entries: readonly FieldEntry[]): boolean => entries.length === 0;
