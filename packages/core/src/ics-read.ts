// Reading an iCalendar file (RFC 5545) for Importera från kalender (docs/planning.md, "Import from a calendar"): its
// name and its events as written, each time with the zone it was written in. Writing one, for a feed, is ics.ts's;
// what the events read become, their repeats worked out, is ics-events.ts's. Only what an event of a church's calendar
// needs is read: VEVENT's text, times, rule, left-out dates and moved times; a VALARM inside is passed over.

/** A time as the file writes it: a day, its clock (none for a day's event), and the zone ('UTC', a TZID, or none). */
export interface IcsTime {
  date: string;
  time: string | null;
  zone: string | null;
}

export interface ReadEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  cancelled: boolean;
  start: IcsTime;
  end: IcsTime | null;
  /** DURATION, in minutes, where there is no DTEND. */
  minutes: number | null;
  rule: Record<string, string> | null;
  exdates: IcsTime[];
  /** The time of the series this event moves (RECURRENCE-ID), or null for a series or an event of its own. */
  moves: IcsTime | null;
}

export interface ReadCalendar {
  name: string | null;
  events: ReadEvent[];
}

/** The file's lines, each folded one (continued on a line that starts with a space or a tab) joined again. */
function unfold(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && lines.length) lines[lines.length - 1] += line.slice(1);
    else if (line) lines.push(line);
  }
  return lines;
}

/** A content line's name, parameters and value: `DTSTART;TZID=Europe/Stockholm:20261206T110000`. */
function property(line: string): { name: string; params: Record<string, string>; value: string } {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length && colon < 0; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) colon = i;
  }
  const head = colon < 0 ? line : line.slice(0, colon);
  const [name = '', ...rest] = head.split(';');
  const params: Record<string, string> = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: colon < 0 ? '' : line.slice(colon + 1) };
}

/** A TEXT value as written, its escapes undone. */
const unescape = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

/** A DATE or DATE-TIME value, or null when it does not read as one. */
export function readTime(value: string, params: Record<string, string> = {}): IcsTime | null {
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (day) return { date: `${day[1]}-${day[2]}-${day[3]}`, time: null, zone: null };
  const at = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/.exec(value);
  if (!at) return null;
  const zone = at[7] ? 'UTC' : (params.TZID ?? null);
  return { date: `${at[1]}-${at[2]}-${at[3]}`, time: `${at[4]}:${at[5]}`, zone };
}

/** A DURATION (`PT1H30M`, `P1D`) in minutes, or null. */
function minutesOf(value: string): number | null {
  const d = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!d) return null;
  const n = (i: number) => Number(d[i] ?? 0);
  return (d[1] === '-' ? -1 : 1) * (n(2) * 7 * 1440 + n(3) * 1440 + n(4) * 60 + n(5));
}

/** An RRULE's parts by name: `FREQ=WEEKLY;BYDAY=TH` is `{FREQ: 'WEEKLY', BYDAY: 'TH'}`. */
function ruleOf(value: string): Record<string, string> {
  const parts = value.split(';').filter((p) => p.includes('='));
  return Object.fromEntries(parts.map((p) => [p.slice(0, p.indexOf('=')).toUpperCase(), p.slice(p.indexOf('=') + 1).toUpperCase()]));
}

type Reading = Omit<ReadEvent, 'start'> & { start: IcsTime | null };
const emptyEvent = (): Reading => ({ uid: '', summary: '', description: '', location: '', cancelled: false, start: null, end: null, minutes: null, rule: null, exdates: [], moves: null });

/** Takes one property of a VEVENT into the event being read. */
function take(e: Reading, p: ReturnType<typeof property>) {
  if (p.name === 'UID') e.uid = p.value;
  else if (p.name === 'SUMMARY') e.summary = unescape(p.value);
  else if (p.name === 'DESCRIPTION') e.description = unescape(p.value);
  else if (p.name === 'LOCATION') e.location = unescape(p.value);
  else if (p.name === 'STATUS') e.cancelled = p.value.toUpperCase() === 'CANCELLED';
  else if (p.name === 'DTSTART') e.start = readTime(p.value, p.params);
  else if (p.name === 'DTEND') e.end = readTime(p.value, p.params);
  else if (p.name === 'DURATION') e.minutes = minutesOf(p.value);
  else if (p.name === 'RRULE') e.rule = ruleOf(p.value);
  else if (p.name === 'EXDATE') e.exdates.push(...p.value.split(',').flatMap((v) => readTime(v, p.params) ?? []));
  else if (p.name === 'RECURRENCE-ID') e.moves = readTime(p.value, p.params);
}

/** What `readIcs` throws for a text that holds no calendar, told apart from a fault in reading one. */
export class NotACalendarError extends Error {
  constructor() {
    super('not a calendar');
  }
}

/** The calendar a file holds; throws NotACalendarError when it is not one. An event without a start that reads is left out. */
export function readIcs(text: string): ReadCalendar {
  const lines = unfold(text.replace(/^﻿/, ''));
  if (!lines.some((l) => l.toUpperCase() === 'BEGIN:VCALENDAR')) throw new NotACalendarError();
  const events: ReadEvent[] = [];
  const stack: string[] = [];
  let name: string | null = null;
  let e = emptyEvent();
  for (const line of lines) {
    const p = property(line);
    if (p.name === 'BEGIN') {
      stack.push(p.value.toUpperCase());
      if (p.value.toUpperCase() === 'VEVENT') e = emptyEvent();
    } else if (p.name === 'END') {
      if (stack.pop() === 'VEVENT' && e.start) events.push({ ...e, start: e.start });
    } else if (stack.at(-1) === 'VEVENT') take(e, p);
    else if (stack.at(-1) === 'VCALENDAR' && p.name === 'X-WR-CALNAME') name = unescape(p.value).trim() || null;
  }
  return { name, events };
}
