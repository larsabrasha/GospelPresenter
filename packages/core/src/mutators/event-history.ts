import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import { VISIBILITIES } from '../calendar.ts';
import { parseEventSnapshot } from '../mutation.ts';
import { can } from '../permissions.ts';
import { eventFields, eventRooms, events, eventVersions, rooms } from '../schema.ts';
import { id, MutationError, type MutatorCtx, type Tx } from './base.ts';
import { calendarNow } from './calendars.ts';
import { editable, placeChanged } from './events.ts';
import { keepEventVersion } from './event-versions.ts';
import { rentalsOn } from './rentals.ts';

export const restoreEventVersionArgs = z.object({ eventId: id, versionId: z.string().min(1).max(200), at: z.number().int() });
/**
 * Återställ (docs/planning.md, "History"): keeps the event as it is now, then gives it what the version holds: its
 * title, times, place, description, note, who may see it and its calendar; its rooms that are still there; and its
 * fields, with their ids, those the version lacks deleted. The renter and the contact only for an Admin while the
 * church has rentals on (else they stay as they are), a calendar removed since is the one its events went to, and the
 * linked presentation follows, as it follows any change.
 */
export async function restoreEventVersion(tx: Tx, a: z.output<typeof restoreEventVersionArgs>, ctx: MutatorCtx) {
  const row = await editable(tx, a.eventId, ctx);
  if (!row || row.isTemplate || row.deletedAt !== null) throw new MutationError('not-found', 'event not found');
  const [v] = await tx
    .select({ data: eventVersions.data })
    .from(eventVersions)
    .where(and(eq(eventVersions.id, a.versionId), eq(eventVersions.eventId, a.eventId)));
  if (!v) throw new MutationError('not-found', 'version not found');
  await keepEventVersion(tx, a.eventId, ctx, true);
  const snap = parseEventSnapshot(v.data);
  const rental = (await rentalsOn(tx)) && can(ctx.role, 'ManageRentals') ? { renter: snap.renter, renterContact: snap.renterContact } : {};
  const calendarId = (snap.calendarId ? await calendarNow(tx, snap.calendarId) : null) ?? row.calendarId;
  const visibility = (VISIBILITIES as readonly string[]).includes(snap.visibility) ? snap.visibility : row.visibility;
  const { title, time, endDate, endTime, place, description, note } = snap;
  await tx
    .update(events)
    .set({ title, date: snap.date ?? row.date, time, endDate, endTime, place, description, note, visibility, calendarId, ...rental, updatedAt: a.at })
    .where(eq(events.id, a.eventId));

  const wanted = snap.rooms.map((r) => r.id);
  const there = wanted.length ? (await tx.select({ id: rooms.id }).from(rooms).where(inArray(rooms.id, wanted))).map((r) => r.id) : [];
  await tx.delete(eventRooms).where(and(eq(eventRooms.eventId, a.eventId), there.length ? notInArray(eventRooms.roomId, there) : undefined));
  for (const roomId of there) await tx.insert(eventRooms).values({ id: `${a.eventId}~${roomId}`, eventId: a.eventId, roomId }).onConflictDoNothing();

  const fieldIds = snap.fields.map((f) => f.id);
  await tx.delete(eventFields).where(and(eq(eventFields.eventId, a.eventId), fieldIds.length ? notInArray(eventFields.id, fieldIds) : undefined));
  for (const [sort, f] of snap.fields.entries()) {
    const set = { eventId: a.eventId, name: f.name, sort, entries: JSON.stringify(f.entries) };
    await tx.insert(eventFields).values({ id: f.id, ...set }).onConflictDoUpdate({ target: eventFields.id, set });
  }
  await placeChanged(tx, a.eventId, a.at, ctx);
}
