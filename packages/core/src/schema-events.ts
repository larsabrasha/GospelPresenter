import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The calendar's synced tables (docs/planning.md), beside the others in schema.ts, which lists them as synced.

/**
 * An event of the calendar (docs/planning.md): what happens in the church, when and where, and who does what (its
 * `event_fields`). A template of events is a row of its own kind here, as a presentation's template is (no date).
 */
export const events = sqliteTable('events', {
  id: text('id').primaryKey(),
  /** May be empty: a row of an imported sheet with a date only. */
  title: text('title').notNull(),
  /** ISO date, `YYYY-MM-DD`; null on a template. */
  date: text('date'),
  /** `HH:MM`, each optional. */
  time: text('time'),
  endDate: text('end_date'),
  endTime: text('end_time'),
  place: text('place'),
  /** Free text for whoever comes; the one text that may be shown outside the church. */
  description: text('description'),
  /** Who may see it outside the church: `hidden`, or `shown` (Visa publikt: its title, time, place and description). */
  visibility: text('visibility').notNull(),
  /** Unused since schema 32, which dropped `busy` (the word such an event was shown with); always null. */
  busyWord: text('busy_word'),
  /** The presentation linked to it, at most one each way; its date, time and place follow the event's. */
  presentationId: text('presentation_id'),
  isTemplate: integer('is_template', { mode: 'boolean' }).notNull().default(false),
  /** Set while it is in the trash. */
  deletedAt: integer('deleted_at'),
  updatedAt: integer('updated_at'),
  /** For those in the church only, never shown outside it: who rents the hall, a key to fetch. Last, as schema 32 added it. */
  note: text('note'),
  /**
   * Who rents the room (docs/planning.md, "Rentals", schema 33): an event with a renter, empty while unnamed, is a
   * rental; null for one that is not. Shown only while the experiment is on, and changed only by an Admin then.
   */
  renter: text('renter'),
  /** How to reach the renter: free text, lines of a name, a phone number, an address; null for none. */
  renterContact: text('renter_contact'),
  /** A template's day of the week, 0 Sunday to 6 Saturday (schema 34): its events' date starts on the next one; null for none, always on an event. */
  weekday: integer('weekday'),
  /**
   * The calendar it is in (docs/calendars.md, schema 35), one each; a calendar removed names the one its
   * events went to (`moved_to`), and none, or one not there, is the church's first.
   */
  calendarId: text('calendar_id'),
});

/**
 * A calendar of the church's (docs/calendars.md; Lars, 2026-12-07): a name and a colour (0–7, the palette
 * Vecka draws with), in an order an Admin keeps. Removed, it stays as a row naming the calendar its events went to
 * (`movedTo`), so a calendar link that named it holds that one instead; such a row is shown nowhere.
 */
export const calendars = sqliteTable('calendars', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: integer('color').notNull(),
  sort: integer('sort').notNull(),
  movedTo: text('moved_to'),
  updatedAt: integer('updated_at'),
});

/**
 * A calendar the church subscribes to (docs/calendars.md, "Subscriptions"; Lars, 2026-12-13): another's calendar at an
 * `.ics` address, such as Sweden's public holidays, which the server fetches once a day for every device. An Admin
 * keeps its name, address and colour (0–7); the server writes when it last fetched it and what failed then, if
 * anything (`error`, null when it was read).
 */
export const calendarSubscriptions = sqliteTable('calendar_subscriptions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  color: integer('color').notNull(),
  fetchedAt: integer('fetched_at'),
  error: text('error'),
  updatedAt: integer('updated_at'),
});

/**
 * An event of a subscribed calendar, as the server last read it: only the server writes these, and nobody changes
 * them. Its id is `{subscription id}~{the imported event's id}`, so a fetch again gives the same ids.
 */
export const subscribedEvents = sqliteTable('subscribed_events', {
  id: text('id').primaryKey(),
  subscriptionId: text('subscription_id').notNull(),
  title: text('title').notNull(),
  date: text('date').notNull(),
  time: text('time'),
  endDate: text('end_date'),
  endTime: text('end_time'),
  place: text('place'),
  description: text('description'),
});

/**
 * A field of an event ("Vem gör vad"): its name and what is in it, `entries` a JSON array of `{text}` or
 * `{person, name}` (a member's user id and their name when picked). `sort` orders an event's fields.
 */
export const eventFields = sqliteTable('event_fields', {
  id: text('id').primaryKey(),
  eventId: text('event_id')
    .notNull()
    .references(() => events.id),
  name: text('name').notNull(),
  sort: integer('sort').notNull(),
  entries: text('entries').notNull(),
});

/**
 * A room of the church's (docs/planning.md, "Rooms"; Lars, 2026-11-29): a name, which an event takes as its place, one
 * or several (`event_rooms`), beside its free text. Kept by an Admin under Inställningar.
 */
export const rooms = sqliteTable('rooms', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  updatedAt: integer('updated_at'),
});

/**
 * An event as it was before a change (docs/planning.md, "History"; Lars, 2026-12-10): what it holds, its rooms and its
 * fields, as JSON (`EventSnapshot`). Only the server writes these, as it does a song's (`song_versions`); `userId` is
 * whose change it was kept before, `createdAt` when that change came.
 */
export const eventVersions = sqliteTable('event_versions', {
  id: text('id').primaryKey(),
  eventId: text('event_id')
    .notNull()
    .references(() => events.id),
  userId: text('user_id').notNull(),
  createdAt: integer('created_at').notNull(),
  data: text('data').notNull(),
});

/** A room an event (or a template) takes, its id `{event id}~{room id}`, the same on every device. */
export const eventRooms = sqliteTable('event_rooms', {
  id: text('id').primaryKey(),
  eventId: text('event_id')
    .notNull()
    .references(() => events.id),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id),
});
