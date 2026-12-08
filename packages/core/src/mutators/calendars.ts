import { and, asc, count, eq, isNull, max } from 'drizzle-orm';
import { z } from 'zod';
import { EVENT_LIMITS } from '../calendar.ts';
import { calendars, events } from '../schema.ts';
import { id, limit, MutationError, requirePermission, type MutatorCtx, type Tx } from './base.ts';

// The church's calendars (docs/calendars.md; Lars, 2026-12-07): a name and a colour each, kept by an Admin,
// and the one each event is in. A calendar removed moves its events to another and names it (`moved_to`), so a calendar
// link that held it holds that one instead.

const calendarName = z.string().trim().min(1).max(EVENT_LIMITS.calendarName);
const color = z
  .number()
  .int()
  .min(0)
  .max(EVENT_LIMITS.calendarColors - 1);

const live = isNull(calendars.movedTo);

/** The calendars in use (not removed), in their order. */
const liveCalendars = (tx: Tx) => tx.select().from(calendars).where(live).orderBy(asc(calendars.sort), asc(calendars.id));

/** The church's first calendar, which an event gets when nothing names one; null only before schema 35's row is there. */
export async function firstCalendar(tx: Tx): Promise<string | null> {
  const [c] = await liveCalendars(tx).limit(1);
  return c?.id ?? null;
}

/** The calendar `calendarId` names now: itself, or the one its events went to when it was removed; null for none there. */
export async function calendarNow(tx: Tx, calendarId: string): Promise<string | null> {
  const [c] = await tx.select().from(calendars).where(eq(calendars.id, calendarId));
  return c ? (c.movedTo ?? c.id) : null;
}

/**
 * An event with no calendar (a row from before schema 35, not made by createEvent) is in the first one: written down
 * before the order or the calendars change, so it stays where it was rather than following whichever is first then.
 */
async function pinUnnamed(tx: Tx, first: string | undefined, at: number) {
  if (first) await tx.update(events).set({ calendarId: first, updatedAt: at }).where(isNull(events.calendarId));
}

export const createCalendarArgs = z.object({ id, name: calendarName, color, at: z.number().int() });
/** A new calendar, last; an id already there is left alone. */
export async function createCalendar(tx: Tx, a: z.output<typeof createCalendarArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const [n] = await tx.select({ n: count(), last: max(calendars.sort) }).from(calendars).where(live);
  limit((n?.n ?? 0) >= EVENT_LIMITS.calendars, 'calendars');
  await tx
    .insert(calendars)
    .values({ id: a.id, name: a.name, color: a.color, sort: (n?.last ?? -1) + 1, movedTo: null, updatedAt: a.at })
    .onConflictDoNothing();
}

export const updateCalendarArgs = z.object({ id, name: calendarName.optional(), color: color.optional(), at: z.number().int() });
/** A calendar's name or colour; one removed is left as it is. */
export async function updateCalendar(tx: Tx, a: z.output<typeof updateCalendarArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const set = { ...(a.name !== undefined ? { name: a.name } : {}), ...(a.color !== undefined ? { color: a.color } : {}) };
  if (Object.keys(set).length) await tx.update(calendars).set({ ...set, updatedAt: a.at }).where(and(eq(calendars.id, a.id), live));
}

export const moveCalendarArgs = z.object({ id, to: z.number().int().min(0), at: z.number().int() });
/** Moves a calendar to the position `to` (past the end is last); the first is the one an event gets by default. */
export async function moveCalendar(tx: Tx, a: z.output<typeof moveCalendarArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const all = await liveCalendars(tx);
  const moved = all.find((c) => c.id === a.id);
  if (!moved) return;
  await pinUnnamed(tx, all[0]?.id, a.at);
  const order = all.filter((c) => c.id !== a.id);
  order.splice(Math.min(a.to, order.length), 0, moved);
  for (const [i, c] of order.entries()) if (c.sort !== i) await tx.update(calendars).set({ sort: i, updatedAt: a.at }).where(eq(calendars.id, c.id));
}

export const deleteCalendarArgs = z.object({ id, moveTo: id, at: z.number().int() });
/**
 * Removes a calendar, its events and templates (in the trash too) moved to `moveTo`, which the removed one names from
 * then on, as do those removed into it before. The last one stays: every event is in one.
 */
export async function deleteCalendar(tx: Tx, a: z.output<typeof deleteCalendarArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const all = await liveCalendars(tx);
  if (!all.some((c) => c.id === a.id)) return;
  if (a.moveTo === a.id || !all.some((c) => c.id === a.moveTo)) throw new MutationError('invalid-args', 'moveTo is another calendar');
  await pinUnnamed(tx, all[0]?.id, a.at);
  await tx.update(events).set({ calendarId: a.moveTo, updatedAt: a.at }).where(eq(events.calendarId, a.id));
  await tx.update(calendars).set({ movedTo: a.moveTo, updatedAt: a.at }).where(eq(calendars.movedTo, a.id));
  await tx.update(calendars).set({ movedTo: a.moveTo, updatedAt: a.at }).where(eq(calendars.id, a.id));
}
