import { locale, t } from '../../i18n.ts';
import type { EventRow, ListRow } from './data.ts';

// Vecka on the start page (docs/planning.md, "Vecka"; Lars, 2026-11-30): the week's days, and each day's events laid
// out as a calendar lays them: an event in two rooms is one block, in its calendar's colour (docs/calendars.md; Lars,
// 2026-12-07; its first room's before), blocks that overlap stand side by side, and a room taken twice at once is a clash.

/** The key of the calendar of events without a room. */
export const NO_ROOM = '';

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS;
const isoOf = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export const addDays = (iso: string, days: number): string => isoOf(dayNumber(iso) + days);

/** The Monday of the week `iso` is in. */
export function mondayOf(iso: string): string {
  const n = dayNumber(iso);
  // 1970-01-01 was a Thursday: day 0 is Thursday, so Monday is 4 days on.
  return isoOf(n - ((n + 3) % 7));
}

/** The seven days from `monday`. */
export const weekDays = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** The week's number as Sweden counts them (ISO 8601): the week that holds the year's first Thursday is week 1. */
export function weekNumber(monday: string): number {
  const thursday = dayNumber(monday) + 3;
  const yearStart = dayNumber(`${isoOf(thursday).slice(0, 4)}-01-01`);
  return Math.floor((thursday - yearStart) / 7) + 1;
}

/**
 * A week's heading in Lista (docs/planning.md, "One list"; Lars, 2026-12-10: activities come back week by week), each
 * the same from its left: "Vecka 50 · 7–13 dec", with the year when it is not today's, and "(denna vecka)" or
 * "(nästa vecka)" after it to help.
 */
export function weekTitle(monday: string, today: string): string {
  const sunday = addDays(monday, 6);
  const year = sunday.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' as const } : {};
  const at = (iso: string) => new Date(`${iso}T12:00`);
  const range = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', ...year }).formatRange(at(monday), at(sunday)).replaceAll('.', '');
  const n = weekNumber(monday);
  const now = mondayOf(today);
  if (monday === now) return t('week.headingThis', { n, range });
  if (monday === addDays(now, 7)) return t('week.headingNext', { n, range });
  return t('week.heading', { n, range });
}

/** Rows in date order cut into their weeks, by the week's Monday; those without a date one group, its Monday ''. */
export function byWeek<R extends { date?: string | null }>(rows: R[]): { monday: string; rows: R[] }[] {
  const weeks: { monday: string; rows: R[] }[] = [];
  for (const r of rows) {
    const monday = r.date ? mondayOf(r.date) : '';
    if (weeks.at(-1)?.monday !== monday) weeks.push({ monday, rows: [] });
    weeks.at(-1)!.rows.push(r);
  }
  return weeks;
}

/** A group's heading from byWeek: its week's, or Utan datum. */
export const groupTitle = (monday: string, today: string) => (monday ? weekTitle(monday, today) : t('presentations.undated'));

/** What has been of this week under a heading of its own, as the days to come have the week's; an older week its own. */
export const earlierTitle = (monday: string, today: string) => (monday === mondayOf(today) ? t('start.earlierThisWeek') : groupTitle(monday, today));

const startOf = (r: { date?: string | null; time?: string | null }) => `${r.date ?? ''} ${r.time ?? ''}`;

/**
 * The `count` weeks nearest today among what has been (`past`, latest first, as the core's view has it), those with
 * nothing in them skipped (issue 156: a press never gives an empty gap, not even after the summer): oldest first, each
 * week's events as they came. `more` while an older week is left.
 */
export function earlierWeeks<R extends { date?: string | null; time?: string | null }>(past: R[], count: number): { weeks: { monday: string; rows: R[] }[]; more: boolean } {
  const all = byWeek(past);
  const inOrder = (a: R, b: R) => (startOf(a) < startOf(b) ? -1 : startOf(a) > startOf(b) ? 1 : 0);
  const weeks = all.slice(0, count).map((w) => ({ monday: w.monday, rows: w.rows.toSorted(inOrder) }));
  return { weeks: weeks.toReversed(), more: all.length > count };
}

/**
 * `rows`, oldest first, with what is to come before what has been, that the latest first: what a search finds, whose
 * nearest Sunday stood under years of older ones before (issue 156). `pastFrom` is where what has been begins. An event
 * is past once its last day is, as in the core's view; one without a date is yet to be.
 */
export function comingThenPast<R extends { date?: string | null; endDate?: string | null }>(rows: R[], today: string): { rows: R[]; pastFrom: number } {
  const isPast = (r: R) => !!r.date && (r.endDate ?? r.date) < today;
  const coming = rows.filter((r) => !isPast(r));
  return { rows: [...coming, ...rows.filter(isPast).toReversed()], pastFrom: coming.length };
}

/** What Lista and Tabell list: what is to come, what a search finds of all there is, or Datum's month. */
export type Listing = 'coming' | 'found' | 'month';

/**
 * `rows` as `listing` has them: a month's in their order, the others by comingThenPast. What is to come leaves out what
 * has been: a search just emptied has it for the moment until the rows are read again.
 */
export function listed<R extends { date?: string | null; endDate?: string | null }>(rows: R[], today: string, listing: Listing): { rows: R[]; pastFrom: number } {
  if (listing === 'month') return { rows, pastFrom: rows.length };
  const all = comingThenPast(rows, today);
  return listing === 'found' ? all : { rows: all.rows.slice(0, all.pastFrom), pastFrom: all.pastFrom };
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** An event as Vecka has it: Lista's row, with its filled fields for its card (WeekHoverCard.tsx), or a bare one. */
export type WeekEvent = EventRow & Partial<Pick<ListRow, 'filled'>>;

/** An event's block on one day: from and to in minutes of the day, its lane among those beside it. */
export interface Block {
  event: WeekEvent;
  /** The first of `rooms`. */
  room: string;
  /** The event's rooms that are shown, or [NO_ROOM]. */
  rooms: string[];
  from: number;
  to: number;
  lane: number;
  lanes: number;
  /** Another block in one of its rooms overlaps it. */
  clash: boolean;
}

/** What day `date` holds of the events shown: those without a time (all day), and the blocks of the rest. */
export interface Day {
  allDay: { event: WeekEvent; room: string }[];
  blocks: Block[];
}

/** The event's rooms not hidden; an event shows while one of its rooms does. */
/** The rooms of `e` not in `hidden`, [NO_ROOM] standing for none: none left, and Lokaler hides it. */
export const shownRooms = (e: Pick<EventRow, 'rooms'>, hidden: ReadonlySet<string>) => (e.rooms.length ? e.rooms.map((r) => r.id) : [NO_ROOM]).filter((r) => !hidden.has(r));

/**
 * Day `date` of `events`, the rooms in `hidden` left out. An event without an end lasts an hour; one that goes on to
 * another day runs to midnight, and from midnight on the days after, as Apple's Calendar, Google's and Outlook show it.
 * One that ends at 00:00 is not on the day it ends (Lars, 2026-12-13: a Friday evening to midnight was drawn on the
 * Saturday too, as a block from 00:00 to 00:00).
 */
export function dayOf(events: WeekEvent[], date: string, hidden: ReadonlySet<string>): Day {
  const endsAtMidnight = (e: WeekEvent) => !!e.time && e.endTime === '00:00' && !!e.endDate && e.endDate !== e.date && e.endDate === date;
  const on = events.filter((e) => e.date && e.date <= date && date <= (e.endDate ?? e.date) && !endsAtMidnight(e));
  const allDay = on.filter((e) => !e.time).flatMap((event) => shownRooms(event, hidden).slice(0, 1).map((room) => ({ event, room })));
  const blocks: Block[] = [];
  for (const event of on.filter((e) => e.time)) {
    const rooms = shownRooms(event, hidden);
    if (!rooms.length) continue;
    const last = (event.endDate ?? event.date) === date;
    const from = event.date === date ? minutes(event.time!) : 0;
    const end = event.endTime ? minutes(event.endTime) : -1;
    const to = !last ? 24 * 60 : event.endTime && (end > from || event.date !== date) ? end : Math.min(from + 60, 24 * 60);
    blocks.push({ event, room: rooms[0]!, rooms, from, to, lane: 0, lanes: 1, clash: false });
  }
  blocks.sort((a, b) => a.from - b.from || b.to - a.to);
  // Lanes within each run of blocks that overlap, as a calendar puts them side by side.
  let run: Block[] = [];
  let runEnd = -1;
  let laneEnds: number[] = [];
  const close = () => run.forEach((b) => (b.lanes = laneEnds.length));
  for (const b of blocks) {
    if (b.from >= runEnd) {
      close();
      run = [];
      laneEnds = [];
    }
    let lane = laneEnds.findIndex((end) => end <= b.from);
    if (lane < 0) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = b.to;
    b.lane = lane;
    run.push(b);
    runEnd = Math.max(runEnd, b.to);
  }
  close();
  const shares = (a: Block, b: Block) => a.rooms.some((r) => r !== NO_ROOM && b.rooms.includes(r));
  for (const b of blocks) b.clash = blocks.some((o) => o !== b && shares(o, b) && o.from < b.to && b.from < o.to);
  return { allDay, blocks };
}

/**
 * The hour a week opens scrolled to: 07, or earlier when an event begins earlier (Lars, 2026-12-13: the whole day, as
 * Apple's Calendar shows it, opened at the morning). An event going on from the day before begins no day's hours.
 */
export function morningOf(days: Day[]): number {
  const starts = days.flatMap((d) => d.blocks).filter((b) => b.from > 0).map((b) => Math.floor(b.from / 60));
  return Math.min(7, ...starts);
}

/** A day's short name ("mån"), over its column or in a phone's strip. */
export const weekday = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: 'short' });

/** A weekday's name's colour: a Sunday's red, as an almanac's red days (Lars, 2026-12-10), the others grey. */
export const weekdayColour = (iso: string) => (new Date(`${iso}T12:00`).getDay() === 0 ? 'text-red-600 dark:text-red-400' : 'text-stone-500 dark:text-stone-400');

/** A Saturday's and a Sunday's column a shade darker in Vecka, as Apple's Calendar has them, faint enough not to look
 * like the page around the card (Lars, 2026-12-10). */
export const weekendTint = (iso: string) => ([0, 6].includes(new Date(`${iso}T12:00`).getDay()) ? 'bg-stone-950/[0.015] dark:bg-white/[0.015]' : '');
