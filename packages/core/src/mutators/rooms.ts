import { and, count, eq, inArray, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import { EVENT_LIMITS } from '../calendar.ts';
import { eventRooms, rooms } from '../schema.ts';
import { id, limit, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { changeable, placeChanged } from './events.ts';

// The church's rooms (docs/planning.md, "Rooms"; Lars, 2026-11-29): a name each, kept by an Admin, and the ones an
// event (or a template) takes, beside its place as free text.

const roomName = z.string().trim().min(1).max(EVENT_LIMITS.roomName);

export const createRoomArgs = z.object({ id, name: roomName, at: z.number().int() });
/** A new room; an id already there is left alone. */
export async function createRoom(tx: Tx, a: z.output<typeof createRoomArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const [n] = await tx.select({ n: count() }).from(rooms);
  limit((n?.n ?? 0) >= EVENT_LIMITS.rooms, 'rooms');
  await tx.insert(rooms).values({ id: a.id, name: a.name, updatedAt: a.at }).onConflictDoNothing();
}

export const renameRoomArgs = z.object({ id, name: roomName, at: z.number().int() });
/** A room renamed; the presentations of the events in it take the new name in their place. */
export async function renameRoom(tx: Tx, a: z.output<typeof renameRoomArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  await tx.update(rooms).set({ name: a.name, updatedAt: a.at }).where(eq(rooms.id, a.id));
  for (const e of await tx.select({ eventId: eventRooms.eventId }).from(eventRooms).where(eq(eventRooms.roomId, a.id))) await placeChanged(tx, e.eventId, a.at, ctx);
}

export const deleteRoomArgs = z.object({ id, at: z.number().int() });
/** A room deleted for good: the events that took it no longer do (they keep their free text). */
export async function deleteRoom(tx: Tx, a: z.output<typeof deleteRoomArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const taken = await tx.select({ eventId: eventRooms.eventId }).from(eventRooms).where(eq(eventRooms.roomId, a.id));
  await tx.delete(eventRooms).where(eq(eventRooms.roomId, a.id));
  await tx.delete(rooms).where(eq(rooms.id, a.id));
  for (const e of taken) await placeChanged(tx, e.eventId, a.at, ctx);
}

export const setEventRoomsArgs = z.object({ eventId: id, roomIds: z.array(id).max(EVENT_LIMITS.rooms), at: z.number().int() });
/**
 * The rooms an event takes, all of them: those not named let go, those named and not taken yet taken (each row's id
 * `{event id}~{room id}`); a room not there is passed over.
 */
export async function setEventRooms(tx: Tx, a: z.output<typeof setEventRoomsArgs>, ctx: MutatorCtx) {
  if (!(await changeable(tx, a.eventId, ctx))) return;
  const wanted = [...new Set(a.roomIds)];
  const there = wanted.length ? await tx.select({ id: rooms.id }).from(rooms).where(inArray(rooms.id, wanted)) : [];
  const ids = there.map((r) => r.id);
  await tx.delete(eventRooms).where(and(eq(eventRooms.eventId, a.eventId), ids.length ? notInArray(eventRooms.roomId, ids) : undefined));
  for (const roomId of ids) await tx.insert(eventRooms).values({ id: `${a.eventId}~${roomId}`, eventId: a.eventId, roomId }).onConflictDoNothing();
  await placeChanged(tx, a.eventId, a.at, ctx);
}
