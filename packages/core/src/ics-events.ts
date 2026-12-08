// What a calendar file's events become in the church's calendar (docs/planning.md, "Import from a calendar"): each
// event from today, a repeating one as each of its times up to a year ahead, its times in the church's zone. The
// repeats are worked out here from the RRULE (RFC 5545 3.3.10), the parts a church's calendar uses: DAILY, WEEKLY on
// its days, MONTHLY on a day or an nth weekday, YEARLY in its months; INTERVAL, COUNT, UNTIL, WKST. An event whose rule
// asks for more is left out, named, rather than imported wrong.
import { EVENT_LIMITS } from './calendar.ts';
import { readIcs, readTime, type IcsTime, type ReadEvent } from './ics-read.ts';
import type { ImportedEventArgs } from './mutator-args.ts';
import { FIELD_RULES } from './mutation.ts';
import { clockIn, instantOf, isTimeZone } from './time-zone.ts';

export interface IcsImport {
  /** The calendar's own name (X-WR-CALNAME), or null. */
  name: string | null;
  events: ImportedEventArgs[];
  /** The events left out, by their title: their rule asks for what is not read. */
  skipped: string[];
}

const DAY = 86_400_000;
/** How far ahead a repeating event's times are made: a year, as a church plans. */
const AHEAD_DAYS = 366;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const UNREAD_PARTS = ['BYSETPOS', 'BYHOUR', 'BYMINUTE', 'BYSECOND', 'BYWEEKNO', 'BYYEARDAY'];

const dayOf = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / DAY;
const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
/** 0 Sunday to 6 Saturday; day 0, 1 January 1970, was a Thursday. */
const weekdayOf = (day: number) => (((day + 4) % 7) + 7) % 7;
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** The instant (ms) of a time with a clock: UTC as it is, its own zone where the platform knows it, else the church's. */
function instant(t: IcsTime, zone: string): number {
  const [h = 0, m = 0] = (t.time ?? '00:00').split(':').map(Number);
  const wall = dayOf(t.date) * 1440 + h * 60 + m;
  if (t.zone === 'UTC') return wall * 60_000;
  return instantOf(wall, t.zone && isTimeZone(t.zone) ? t.zone : zone);
}

/** What makes a time one of a series, to match it with a date left out or a time moved: its day, or its instant. */
const keyOf = (t: IcsTime, zone: string) => (t.time === null ? t.date : String(instant(t, zone)));

type ByDay = { n: number | null; weekday: number };

/** The days a month holds for a rule: its BYMONTHDAY, its BYDAY (every Sunday, the second, the last), or `day`. */
function monthDays(year: number, month: number, day: number, byMonthDay: number[] | null, byDay: ByDay[] | null): number[] {
  const first = Date.UTC(year, month, 1) / DAY;
  const length = daysIn(year, month);
  if (byMonthDay) return byMonthDay.flatMap((d) => (d > 0 && d <= length ? [first + d - 1] : d < 0 && -d <= length ? [first + length + d] : []));
  if (!byDay) return day <= length ? [first + day - 1] : [];
  return byDay.flatMap(({ n, weekday }) => {
    const all = Array.from({ length }, (_, i) => first + i).filter((d) => weekdayOf(d) === weekday);
    if (n === null) return all;
    const pick = n > 0 ? all[n - 1] : all[all.length + n];
    return pick === undefined ? [] : [pick];
  });
}

/** A rule's days for one period (a day, a week, a month or a year from the first), before COUNT and UNTIL. */
type Period = (k: number) => number[];

/** The period of `rule` from the day `first`, or null when the rule asks for what is not read. */
function periodOf(rule: Record<string, string>, first: number): Period | null {
  if (UNREAD_PARTS.some((p) => p in rule)) return null;
  const interval = Number(rule.INTERVAL ?? 1);
  const byDay = rule.BYDAY?.split(',').map((d) => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d)) ?? null;
  if (!Number.isInteger(interval) || interval < 1 || byDay?.some((d) => !d)) return null;
  const days: ByDay[] | null = byDay?.map((d) => ({ n: d![1] ? Number(d![1]) : null, weekday: WEEKDAYS.indexOf(d![2]!) })) ?? null;
  const byMonthDay = rule.BYMONTHDAY?.split(',').map(Number) ?? null;
  const byMonth = rule.BYMONTH?.split(',').map((m) => Number(m) - 1) ?? null;
  if (byMonthDay?.some((d) => !Number.isInteger(d) || d === 0) || byMonth?.some((m) => !Number.isInteger(m) || m < 0 || m > 11)) return null;
  const inMonths = (ds: number[]) => (byMonth ? ds.filter((d) => byMonth.includes(new Date(d * DAY).getUTCMonth())) : ds);
  const start = new Date(first * DAY);
  const [year, month, date] = [start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()];
  switch (rule.FREQ) {
    case 'DAILY':
      return (k) => inMonths([first + k * interval]).filter((d) => !days || days.some((b) => b.weekday === weekdayOf(d)));
    case 'WEEKLY': {
      const wkst = Math.max(0, WEEKDAYS.indexOf(rule.WKST ?? 'MO'));
      const week0 = first - ((weekdayOf(first) - wkst + 7) % 7);
      const weekdays = days ? days.map((b) => b.weekday) : [weekdayOf(first)];
      return (k) => inMonths(weekdays.map((w) => week0 + 7 * interval * k + ((w - wkst + 7) % 7)).toSorted((a, b) => a - b));
    }
    case 'MONTHLY':
      return (k) => {
        const m = month + k * interval;
        return inMonths(monthDays(year + Math.floor(m / 12), ((m % 12) + 12) % 12, date, byMonthDay, days));
      };
    case 'YEARLY':
      if (days && !byMonth) return null; // the nth weekday of a whole year
      return (k) => (byMonth ?? [month]).flatMap((m) => monthDays(year + k * interval, m, date, byMonthDay, days)).toSorted((a, b) => a - b);
    default:
      return null;
  }
}

/** The days of a repeating event's times from its first to `last`, within its COUNT and UNTIL; null when not read. */
function repeats(e: ReadEvent, last: number, zone: string): number[] | null {
  const rule = e.rule!;
  const first = dayOf(e.start.date);
  const period = periodOf(rule, first);
  if (!period) return null;
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const until = rule.UNTIL ? readTime(rule.UNTIL) : null;
  const within = (d: number) => !until || (until.time === null ? d <= dayOf(until.date) : instant({ ...e.start, date: dateOf(d) }, zone) <= instant(until, zone));
  const out: number[] = [];
  for (let k = 0, seen = 0; k < 10_000 && seen < count; k++) {
    const ds = period(k).filter((d) => d >= first);
    if (!ds.length && period(k).some((d) => d > last)) break;
    for (const d of ds) {
      if (d > last || !within(d) || seen >= count) return out;
      out.push(d);
      seen++;
    }
  }
  return out;
}

/** cyrb53: a 53-bit hash, so an event's id is the same at every import of it. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** How long an event lasts: minutes for one with a clock, days (at least one) for a day's event. */
function lengthOf(e: ReadEvent, zone: string): number {
  if (e.start.time === null) {
    if (e.end) return Math.max(1, dayOf(e.end.date) - dayOf(e.start.date));
    return Math.max(1, Math.ceil((e.minutes ?? 1440) / 1440));
  }
  if (e.end?.time) return Math.max(0, (instant(e.end, zone) - instant(e.start, zone)) / 60_000);
  return Math.max(0, e.minutes ?? 0);
}

/** One time of an event as the church's calendar keeps it, or null when it ended before `today`. */
function eventAt(e: ReadEvent, start: IcsTime, id: string, zone: string, today: string): ImportedEventArgs | null {
  const length = lengthOf(e, zone);
  const text = { title: e.summary.trim().slice(0, EVENT_LIMITS.title), description: e.description.trim().slice(0, FIELD_RULES.description.max) || null };
  const place = e.location.trim().slice(0, FIELD_RULES.location.max) || null;
  if (start.time === null) {
    const endDate = length > 1 ? dateOf(dayOf(start.date) + length - 1) : null;
    if ((endDate ?? start.date) < today) return null;
    return { id, ...text, date: start.date, time: null, endDate, endTime: null, place, fields: [] };
  }
  const from = instant(start, zone);
  const [begins, ends] = [clockIn(zone, from), clockIn(zone, from + length * 60_000)];
  if ((length ? ends : begins).slice(0, 10) < today) return null;
  const endDate = length && ends.slice(0, 10) !== begins.slice(0, 10) ? ends.slice(0, 10) : null;
  return { id, ...text, date: begins.slice(0, 10), time: begins.slice(11), endDate, endTime: length ? ends.slice(11) : null, place, fields: [] };
}

/**
 * The events of a calendar file from `today` (YYYY-MM-DD in `zone`, the church's): each that ends today or later, a
 * repeating one as each time from today to a year ahead, its dates left out left out and its moved times moved.
 * Throws when the text is not a calendar.
 */
export function eventsFromIcs(text: string, opts: { today: string; zone: string }): IcsImport {
  const { name, events } = readIcs(text);
  const { today, zone } = opts;
  const last = dayOf(today) + AHEAD_DAYS;
  const uidOf = (e: ReadEvent) => e.uid || hash(`${e.summary}|${e.start.date}|${e.start.time}`);
  // The times moved, by series and the time they move.
  const moved = new Map<string, Map<string, ReadEvent>>();
  for (const e of events.filter((x) => x.moves)) {
    const series = moved.get(uidOf(e)) ?? new Map<string, ReadEvent>();
    moved.set(uidOf(e), series.set(keyOf(e.moves!, zone), e));
  }
  const out: ImportedEventArgs[] = [];
  const skipped: string[] = [];
  const add = (e: ReadEvent, start: IcsTime, key: string) => {
    const made = e.cancelled ? null : eventAt(e, start, `ics-${hash(`${uidOf(e)}|${key}`)}`, zone, today);
    if (made) out.push(made);
  };
  for (const e of events.filter((x) => !x.moves)) {
    if (!e.rule) {
      add(e, e.start, keyOf(e.start, zone));
      continue;
    }
    const days = repeats(e, last, zone);
    if (!days) {
      skipped.push(e.summary.trim());
      continue;
    }
    const left = new Set(e.exdates.map((x) => keyOf(x, zone)));
    const leftDays = new Set(e.exdates.filter((x) => x.time === null).map((x) => x.date));
    const series = moved.get(uidOf(e));
    for (const d of days) {
      const at: IcsTime = { ...e.start, date: dateOf(d) };
      const key = keyOf(at, zone);
      if (left.has(key) || leftDays.has(at.date)) continue;
      const instead = series?.get(key);
      series?.delete(key);
      if (instead) add({ ...instead, uid: uidOf(e) }, instead.start, key);
      else add(e, at, key);
    }
  }
  // A moved time whose series gave no time it moves (one past a year ahead, or a series not in the file): as it is.
  for (const series of moved.values()) for (const [key, e] of series) add(e, e.start, key);
  out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  return { name, events: out, skipped };
}
