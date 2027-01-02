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

/** When an event is, as its fields hold it: no time is all day, no end date ends on its first day. */
export interface EventWhen {
  date: string | null;
  endDate: string | null;
  time: string | null;
  endTime: string | null;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dayNumber = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;

const daysAfter = (date: string, days: number): string => new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);

const DAY = 24 * 60;

/**
 * The longest an event goes on past midnight by its times alone, in minutes (issue 172): half a day. 9 typed for 21 makes
 * an event 12 hours too long, so that slip is always past it, as 11:00 to 10:00 is; a longer night names its end date.
 */
const LONGEST_NIGHT = 12 * 60;

/**
 * The end date an event on `date` has by its times alone: the day after for an end time before the start (23:30 to 00:30),
 * LONGEST_NIGHT at most, else none. `anyLength` for a template's times, which have no date to say it with.
 */
export function endDateFrom(date: string, time: string | null, endTime: string | null, anyLength = false): string | null {
  if (!time || !endTime || endTime >= time) return null;
  return anyLength || minutes(endTime) + DAY - minutes(time) <= LONGEST_NIGHT ? daysAfter(date, 1) : null;
}

/**
 * The end a change gives an event, but for what it names itself. A start time moved moves the end time as far, as Apple's
 * and Google's calendars do (Lars, 2026-11-28), past midnight too for an event of LONGEST_NIGHT at most (issue 172); a
 * longer one's stays where it would pass midnight, as one before the start does, which has no length to keep. A date moved
 * moves the end date as far. Times changed give the end date they say (`endDateFrom`), unless the event is over more days.
 */
export function keepLength(was: EventWhen, change: Partial<EventWhen>): { endTime?: string; endDate?: string | null } {
  const out: { endTime?: string; endDate?: string | null } = {};
  const days = was.date && was.endDate ? dayNumber(was.endDate) - dayNumber(was.date) : 0;
  if (change.time && change.endTime === undefined && was.time && was.endTime) {
    const overnight = was.date ? days : Number(was.endTime < was.time);
    const length = overnight * DAY + minutes(was.endTime) - minutes(was.time);
    const end = minutes(was.endTime) + minutes(change.time) - minutes(was.time);
    if (length >= 0 && end >= 0 && end < DAY) out.endTime = hhmm(end);
    else if (length >= 0 && length <= LONGEST_NIGHT && change.endDate === undefined) out.endTime = hhmm((end + DAY) % DAY);
  }
  const date = change.date ?? was.date;
  if (!date || change.endDate !== undefined) return out;
  const time = change.time === undefined ? was.time : change.time;
  const endTime = out.endTime ?? (change.endTime === undefined ? was.endTime : change.endTime);
  const byTimes = days === 0 || (!!was.date && was.endDate === endDateFrom(was.date, was.time, was.endTime));
  const retimed = time !== was.time || endTime !== was.endTime;
  let endDate = was.endDate && daysAfter(date, days);
  if (byTimes && retimed) endDate = endDateFrom(date, time, endTime) ?? (days === 0 ? endDate : null);
  if (endDate !== was.endDate) out.endDate = endDate;
  return out;
}

/**
 * Whether an event ends before it starts, which its forms say and do not save: an end date before the first day,
 * or on one day an end time before the start. One that ends after midnight ends the day after, so its end date says so
 * (`endDateFrom` gives it). A template has no date: 22:00 to 01:00 there is an end the day after.
 */
export function endsBeforeStart(when: EventWhen): boolean {
  if (!when.date) return false;
  const last = when.endDate ?? when.date;
  if (last !== when.date) return last < when.date;
  return !!when.time && !!when.endTime && when.endTime < when.time;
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
