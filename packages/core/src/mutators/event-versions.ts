import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { entriesOf } from '../calendar.ts';
import { HISTORY_VERSION_LIMIT, SONG_VERSION_WINDOW_MS, type EventSnapshot } from '../mutation.ts';
import { eventFields, eventRooms, events, eventVersions, rooms } from '../schema.ts';
import type { MutatorCtx, Tx } from './base.ts';
import { historyCutoff, keepVersion, type VersionRows } from './versions.ts';

// An event's history (docs/planning.md, "History"; Lars, 2026-12-10), kept as a song's is (history.ts): before the
// server runs a change to what an event holds, it keeps the event as it was, its rooms and fields with it. One person's
// changes within 30 minutes of the newest version make no new one, someone else's do. A template, an event in the
// trash, and one whose last day is more than HISTORY_DAYS past keep none; the history of such past events goes
// whenever a version is kept, so what every device holds stays small. Clients do not write versions.

/** The event as it is where this runs, or null for one not there. Keys in a fixed order, so equal events give equal JSON. */
async function eventSnapshot(tx: Tx, eventId: string): Promise<EventSnapshot | null> {
  const [e] = await tx.select().from(events).where(eq(events.id, eventId));
  if (!e) return null;
  const taken = await tx
    .select({ id: rooms.id, name: rooms.name })
    .from(eventRooms)
    .innerJoin(rooms, eq(rooms.id, eventRooms.roomId))
    .where(eq(eventRooms.eventId, eventId))
    .orderBy(asc(rooms.name), asc(rooms.id));
  const fields = await tx.select().from(eventFields).where(eq(eventFields.eventId, eventId)).orderBy(asc(eventFields.sort), asc(eventFields.id));
  return {
    title: e.title,
    date: e.date,
    time: e.time,
    endDate: e.endDate,
    endTime: e.endTime,
    place: e.place,
    rooms: taken,
    description: e.description,
    note: e.note,
    visibility: e.visibility,
    calendarId: e.calendarId,
    renter: e.renter,
    renterContact: e.renterContact,
    fields: fields.map((f) => ({ id: f.id, name: f.name, entries: entriesOf(f.entries) })),
  };
}

/**
 * Keeps the event as it is now, before a change to what it holds: on the server only (`ctx.now`). Unless `always` (a
 * restore), none when the same person kept the newest under 30 minutes ago. First, the history of every event past
 * the cutoff goes.
 */
export async function keepEventVersion(tx: Tx, eventId: string, ctx: MutatorCtx, always = false) {
  if (ctx.now === undefined) return;
  const cutoff = historyCutoff(ctx.now);
  const lastDay = sql<string | null>`coalesce(${events.endDate}, ${events.date})`;
  await tx.delete(eventVersions).where(inArray(eventVersions.eventId, tx.select({ id: events.id }).from(events).where(lt(lastDay, cutoff))));
  const [row] = await tx.select({ isTemplate: events.isTemplate, deletedAt: events.deletedAt, date: events.date, endDate: events.endDate }).from(events).where(eq(events.id, eventId));
  if (!row || row.isTemplate || row.deletedAt !== null || (row.endDate ?? row.date ?? '') < cutoff) return;
  const snapshot = await eventSnapshot(tx, eventId);
  if (!snapshot) return;
  const newestFirst = [desc(eventVersions.createdAt), desc(eventVersions.id)];
  const own = eq(eventVersions.eventId, eventId);
  const rows: VersionRows = {
    newest: async () => (await tx.select({ userId: eventVersions.userId, createdAt: eventVersions.createdAt, data: eventVersions.data }).from(eventVersions).where(own).orderBy(...newestFirst).limit(1))[0],
    has: async (versionId) => (await tx.select({ id: eventVersions.id }).from(eventVersions).where(eq(eventVersions.id, versionId))).length > 0,
    ids: async () => (await tx.select({ id: eventVersions.id }).from(eventVersions).where(own).orderBy(...newestFirst)).map((v) => v.id),
    insert: async (v) => void (await tx.insert(eventVersions).values({ ...v, eventId })),
    remove: async (versionId) => void (await tx.delete(eventVersions).where(and(own, eq(eventVersions.id, versionId)))),
  };
  await keepVersion(rows, eventId, JSON.stringify(snapshot), ctx, { limit: HISTORY_VERSION_LIMIT, windowMs: SONG_VERSION_WINDOW_MS, always });
}
