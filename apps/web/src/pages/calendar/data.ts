// What the calendar's pages read (docs/planning.md): the core's views of events, and the members a field may name,
// from the server, kept for offline on this device.
import type { FieldEntry, Visibility } from '@gp/core';
import { useEffect, useState } from 'react';
import { api } from '../../auth/api.ts';
import type { ReadDb } from '../../db/share.ts';
import { t } from '../../i18n.ts';
import { fullDate, tileOf } from '../dashboard.ts';
import { weekdayName } from '../templates.ts';
import { addDays, shownRooms } from './week.ts';
import { endsNextDay } from './when.ts';

/** The tables the calendar's views read: a page reads again when one of them changes. */
export const CALENDAR_READS = ['events', 'event_fields', 'presentations', 'presentation_items', 'rooms', 'event_rooms', 'calendars', 'calendar_subscriptions', 'subscribed_events'];

export interface EventRow {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  /** The place as written, beside the rooms. */
  place: string | null;
  rooms: Room[];
  /** Where it is, as one text: the rooms by name, then the place as written. */
  where: string | null;
  description: string | null;
  /** For those in the church only. */
  note: string | null;
  visibility: Visibility;
  presentation: { id: string; name: string } | null;
  /** A rental's renter, empty while unnamed; null for an event that is no rental (Rentals.tsx). */
  renter: string | null;
  renterContact: string | null;
  /** A template's day of the week, 0 Sunday to 6 Saturday; null for none, and on an event. */
  weekday: number | null;
  /** The calendar it is in (docs/calendars.md), the church's first while it names none; a subscription's for one of its events. */
  calendarId: string;
  /** An event of a subscribed calendar (docs/calendars.md, "Subscriptions"): nobody opens or changes it. */
  subscribed?: boolean;
}
/** What the start page's filters read of a row: its members, its words. */
export type Facets = { persons: string[]; search: string };
export type ListRow = EventRow & Facets & { filled: { name: string; text: string }[] };
type Cell = { id: string; entries: FieldEntry[] };
export type TableData = { columns: string[]; rows: (EventRow & Facets & { cells: Record<string, Cell> })[] };
/** Which events a view reads: the coming or the past, a month's, a week's from its Monday (Vecka), or all of them (a search). */
export type Scope = ({ today: string; past?: boolean } | { month: string } | { week: string } | { all: true }) & {
  /** The subscribed calendars' events too, as the start page's Lista, Tabell and Vecka show them (docs/calendars.md). */
  subscribed?: true;
};
export type EventField = { id: string; name: string; entries: FieldEntry[] };
export type EventPage = Omit<EventRow, 'presentation'> & {
  presentation: { id: string; name: string; items: number } | null;
  isTemplate: boolean;
  deletedAt: number | null;
  updatedAt: number | null;
  fields: EventField[];
};
export type Suggestions = { titles: string[]; places: string[]; fieldNames: string[]; texts: Record<string, string[]> };

export const calendarList = (db: ReadDb, scope: Scope) => db.view<ListRow[]>('calendarListView', scope);
/**
 * Vecka's rows: its week's and those of the weeks either side of it, so a phone's swipe shows the next week or day as it
 * comes (Lars, 2026-12-10); an event in two of them once.
 */
export async function calendarWeeks(db: ReadDb, week: string): Promise<ListRow[]> {
  const all = await Promise.all([-7, 0, 7].map((by) => calendarList(db, { week: addDays(week, by), subscribed: true })));
  const seen = new Set<string>();
  return all.flat().filter((r) => !seen.has(r.id) && !!seen.add(r.id));
}
/** How many events are coming and how many past, counted rather than read. */
export const eventCounts = (db: ReadDb, today: string) => db.view<{ coming: number; past: number; subscribed: number }>('eventCountsView', { today });
export const calendarTable = (db: ReadDb, scope: Scope) => db.view<TableData>('calendarTableView', scope);

/** The start page's filters (docs/planning.md, "One list"): each one on narrows the rows; all of them together. */
export interface StartFilter {
  presentation: boolean;
  mine: boolean;
  /** Uthyrningar: only the rentals, while the church has them on. */
  rentals?: boolean;
  /** What is typed in the search, every word to be found. */
  query: string;
  /** A day picked in Kalender, `YYYY-MM-DD`. */
  day: string | null;
  /** Kalendrar: the calendars left out (docs/calendars.md), none while the church has one. */
  hidden?: ReadonlySet<string>;
  /** Lokaler: the rooms left out, NO_ROOM for the events without one; an event shows while one of its rooms does. */
  rooms?: ReadonlySet<string>;
}

/** Whether row `e` passes filter `f`, for the member `userId` (Mina). */
export const passes = (f: StartFilter, userId: string) => {
  const words = f.query.toLocaleLowerCase('sv').split(/\s+/).filter(Boolean);
  return (e: EventRow & Facets) =>
    (!f.presentation || !!e.presentation) &&
    (!f.mine || e.persons.includes(userId)) &&
    (!f.rentals || e.renter !== null) &&
    !f.hidden?.has(e.calendarId) &&
    (!f.rooms?.size || shownRooms(e, f.rooms).length > 0) &&
    words.every((w) => e.search.includes(w)) &&
    (!f.day || e.date === f.day);
};

/** One of the church's calendars (docs/calendars.md): its colour 0–7, and how many events are in it; `subscribed` for a subscription. */
export type Calendar = { id: string; name: string; color: number; events: number; subscribed?: boolean };
/**
 * A calendar the church subscribes to (docs/calendars.md, "Subscriptions"): its address, when the server last fetched
 * it and what failed then (`unreachable`, `not-a-calendar`), and how many of its events are coming.
 */
export type CalendarSubscription = { id: string; name: string; url: string; color: number; fetchedAt: number | null; error: string | null; events: number };
export const calendarSubscriptions = (db: ReadDb, today: string) => db.view<CalendarSubscription[]>('calendarSubscriptionsView', { today });
/** The church's calendars in their order; the first is the one an event gets when nothing names one. */
export const calendars = (db: ReadDb) => db.view<Calendar[]>('calendarsView', {});
export const eventPage = (db: ReadDb, id: string) => db.view<EventPage | null>('eventView', { id });
export const eventTemplates = (db: ReadDb) => db.view<(EventRow & { fields: string[] })[]>('eventTemplatesView', {});
export const eventSuggestions = (db: ReadDb) => db.view<Suggestions>('eventSuggestionsView', {});
export const personEvents = (db: ReadDb, person: string, today: string) => db.view<(EventRow & { fields: string[] })[]>('personEventsView', { person, today });
export const presentationEvent = (db: ReadDb, presentationId: string) => db.view<EventRow | null>('presentationEventView', { presentationId });
/** A room of the church's (docs/planning.md, "Rooms"). */
export type Room = { id: string; name: string };
export const rooms = (db: ReadDb) => db.view<Room[]>('roomsView', {});
/** Whether the church has Uthyrning on, the experiment a Superadmin turns on (Rentals.tsx). */
export const rentalsOn = (db: ReadDb) => db.view<boolean>('rentalsView', {});
/** The church's IANA time zone, Stockholm while it has chosen none (docs/planning.md, "Time zone"). */
export const orgTimeZone = (db: ReadDb) => db.view<string>('timeZoneView', {});
/** Another event that takes one of an event's rooms while it does: the room's name, the event, its times. */
export type RoomClash = { room: string; eventId: string; title: string } & Pick<EventRow, 'date' | 'time' | 'endDate' | 'endTime'>;
export const roomClashes = (db: ReadDb, eventId: string) => db.view<RoomClash[]>('roomClashesView', { eventId });

/** "11:00–12:00", "11:00", "23:30 – mån 00:30" past midnight, short enough for a phone's chip (issue 172), or more days' start and end. */
export function whenText(e: Pick<EventRow, 'date' | 'time' | 'endDate' | 'endTime'>): string {
  if (e.endDate && endsNextDay(e)) return `${e.time} – ${tileOf(e.endDate).weekday} ${e.endTime}`;
  // No time is all day, as iOS's Calendar has it (docs/planning.md).
  const time = e.time ? `${e.time}${e.endTime && !e.endDate ? `–${e.endTime}` : ''}` : t('event.allDay');
  if (e.endDate) return `${time} – ${fullDate(e.endDate, false)}${e.time && e.endTime ? ` ${e.endTime}` : ''}`;
  return time;
}

/** Its day and its times as one line, "söndag 6 december · 11:00–12:30"; a template's weekday and times, "Söndag · 11:00–12:00". */
export function whenLine(e: Pick<EventRow, 'date' | 'time' | 'endDate' | 'endTime'> & { weekday?: number | null }): string {
  const day = e.date ? fullDate(e.date, false) : e.weekday != null ? weekdayName(e.weekday) : '';
  return [day, whenText(e)].filter(Boolean).join(' · ');
}

/** The fields Ny händelse gives when the organisation has no template yet (docs/planning.md, "Templates"). */
export const DEFAULT_FIELDS = ['Mötesledning', 'Predikan', 'Musik', 'Ljud', 'Bild'];

// ------------------------------------------------------------------ the members

export interface Person {
  id: string;
  name: string;
}

const KEY = 'gp-people';
let people: Person[] | null = null;
let asking: Promise<Person[]> | null = null;

function stored(): Person[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Person[]) : [];
  } catch {
    return [];
  }
}

/** The organisation's members, from the server, else as this device last had them (offline). */
export function loadPeople(): Promise<Person[]> {
  asking ??= api<Person[]>('GET', '/api/people')
    .then((r) => {
      if (r.error || !Array.isArray(r.body)) return stored();
      people = r.body;
      try {
        localStorage.setItem(KEY, JSON.stringify(r.body));
      } catch {
        // storage refused: they are asked for again next time
      }
      return r.body;
    })
    .catch(() => stored())
    .finally(() => (asking = null));
  return asking;
}

/** The members, as last known at once and then from the server. */
export function usePeople(): Person[] {
  const [list, setList] = useState<Person[]>(() => people ?? stored());
  useEffect(() => {
    let live = true;
    void loadPeople().then((p) => live && setList(p));
    return () => {
      live = false;
    };
  }, []);
  return list;
}
