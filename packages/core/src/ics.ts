// iCalendar (RFC 5545) as a calendar app subscribes to it: a VCALENDAR of VEVENTs, written by hand (a few properties
// are all a feed needs). A time is the wall clock the church wrote, in the church's zone (time-zone.ts), given as UTC
// (Lars, 2026-12-03): every calendar reads that alike and shows it in its reader's own zone, with no VTIMEZONE to
// write for each zone a church may be in, and no floating time a calendar places in a zone of its choosing. The feed
// is written anew at each fetch, so a change of a zone's rules reaches it then. X-WR-TIMEZONE names the zone besides.
import { instantOf } from './time-zone.ts';

/** One event of a feed, its times as the calendar keeps them (docs/planning.md, "All day"). */
export interface IcsEvent {
  /** Unique and the same at every fetch, so a calendar updates the event rather than adding it again. */
  uid: string;
  title: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`; null for all day. */
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  location: string | null;
  /** Plain text; lines are kept. */
  description: string | null;
  url: string | null;
  /** When it last changed (ms), or null. */
  updatedAt: number | null;
  /** Its calendar's name (CATEGORIES), for a calendar app that shows it; none for a church with one calendar. */
  category?: string | null;
}

export interface IcsCalendar {
  /** The calendar's name, which a calendar app shows until the reader renames it. */
  name: string;
  /** The IANA zone the events' times are in. */
  timeZone: string;
  events: IcsEvent[];
  /** Now (ms): each event's DTSTAMP. */
  now: number;
}

/** A text value: backslash, semicolon, comma and line breaks escaped (RFC 5545 3.3.11). */
export function icsEscape(text: string): string {
  return text.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** A character's length in UTF-8 (the core has no TextEncoder: it runs where neither the DOM's nor Node's types are). */
const octets = (ch: string) => {
  const c = ch.codePointAt(0)!;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};

/** A content line folded at 75 octets (RFC 5545 3.1), never inside a character, the next part after CRLF and a space. */
export function icsFold(line: string): string {
  const parts: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const n = octets(ch);
    // The first part may have 75 octets; a later one 74, after the space it starts with.
    if (size + n > (parts.length ? 74 : 75)) {
      parts.push(part);
      part = '';
      size = 0;
    }
    part += ch;
    size += n;
  }
  parts.push(part);
  return parts.join('\r\n ');
}

const DAY = 1440;
/** Minutes since 1970 of a date and a time, counted as if UTC: a wall clock, its zone not yet applied. */
const at = (date: string, hhmm: string | null) =>
  (Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 60_000) +
  (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : 0);
/** `YYYYMMDD` of minutes since 1970. */
const dateText = (m: number) => new Date(m * 60_000).toISOString().slice(0, 10).replaceAll('-', '');
/** `YYYYMMDDTHHMMSSZ` of milliseconds: a time in UTC. */
const utcText = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

/**
 * An event's start and end, as the room's clashes count them (views/calendar.ts `span`): all day from its first day to
 * after its last; with a time, to its end time, to the end of its last day when it has an end date and no end time,
 * and an hour when it has neither. An end not after the start is an hour after it.
 */
function times(e: IcsEvent, zone: string): string[] {
  if (!e.time) return [`DTSTART;VALUE=DATE:${dateText(at(e.date, null))}`, `DTEND;VALUE=DATE:${dateText(at(e.endDate ?? e.date, null) + DAY)}`];
  const start = at(e.date, e.time);
  const end = e.endTime ? at(e.endDate ?? e.date, e.endTime) : e.endDate ? at(e.endDate, null) + DAY : start + 60;
  return [`DTSTART:${utcText(instantOf(start, zone))}`, `DTEND:${utcText(instantOf(end > start ? end : start + 60, zone))}`];
}

function eventLines(e: IcsEvent, stamp: string, zone: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${icsEscape(e.uid)}`,
    `DTSTAMP:${stamp}`,
    ...(e.updatedAt ? [`LAST-MODIFIED:${utcText(e.updatedAt)}`] : []),
    ...times(e, zone),
    `SUMMARY:${icsEscape(e.title)}`,
    ...(e.location ? [`LOCATION:${icsEscape(e.location)}`] : []),
    ...(e.category ? [`CATEGORIES:${icsEscape(e.category)}`] : []),
    ...(e.description ? [`DESCRIPTION:${icsEscape(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    'END:VEVENT',
  ];
}

/** The whole feed, its lines ended by CRLF and folded, as RFC 5545 has them. */
export function icsText(c: IcsCalendar): string {
  const stamp = utcText(c.now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gospel Presenter//Gospel Presenter 2.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(c.name)}`,
    `X-WR-TIMEZONE:${c.timeZone}`,
    // How often to fetch it again: Apple's calendar reads the first, Outlook the second; Google keeps its own pace.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...c.events.flatMap((e) => eventLines(e, stamp, c.timeZone)),
    'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
