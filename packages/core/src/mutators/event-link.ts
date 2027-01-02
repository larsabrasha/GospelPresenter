import { and, eq, isNull, type SQL } from 'drizzle-orm';
import { EVENT_LIMITS, keepLength } from '../calendar.ts';
import { events, presentations } from '../schema.ts';
import type { MutatorCtx, Tx } from './base.ts';
import { firstCalendar } from './calendars.ts';
import { keepEventVersion } from './event-versions.ts';
import { requireRentalRight } from './rentals.ts';

// A presentation is what shows at an event, and its date is the event's (docs/planning.md, "One date"; Lars,
// 2026-11-28): a presentation with a date has its event, made with it, and its date, time and place, changed from the
// presentation, are written to the event too, and its name is the event's title (Lars, 2026-11-29: one name). The
// event's own changes reach the presentation in events.ts. A rental is changed only by one who may change it (rentals.ts),
// from its presentation too.

/**
 * The event of presentation `presentationId` after its date, time or place was set: written there, the end moving with
 * the start (`keepLength`); made when it has a date and no event (its id the presentation's, the same on every device); let go when its date was taken away, the
 * event staying in the calendar. An event of that id already there (one in the trash) leaves it without one.
 */
export async function eventFollowsPresentation(tx: Tx, presentationId: string, at: number, ctx: MutatorCtx) {
  const [p] = await tx.select().from(presentations).where(and(eq(presentations.id, presentationId), eq(presentations.isTemplate, false)));
  if (!p) return;
  const [linked] = await tx
    .select({ id: events.id, renter: events.renter, date: events.date, time: events.time, endDate: events.endDate, endTime: events.endTime })
    .from(events)
    .where(and(eq(events.presentationId, p.id), eq(events.isTemplate, false), isNull(events.deletedAt)));
  if (linked) {
    await requireRentalRight(tx, linked.renter, ctx);
    const when = { date: p.eventDate, time: p.time };
    if (p.eventDate) await keepEventVersion(tx, linked.id, ctx);
    if (p.eventDate) await tx.update(events).set({ ...when, ...keepLength(linked, when), place: p.location, updatedAt: at }).where(eq(events.id, linked.id));
    else await tx.update(events).set({ presentationId: null, updatedAt: at }).where(eq(events.id, linked.id));
    return;
  }
  if (!p.eventDate) return;
  const [taken] = await tx.select({ id: events.id }).from(events).where(eq(events.id, p.id));
  if (taken) return;
  await tx.insert(events).values({
    id: p.id,
    title: p.name.slice(0, EVENT_LIMITS.title),
    date: p.eventDate,
    time: p.time,
    endDate: null,
    endTime: null,
    place: p.location,
    description: p.description,
    visibility: 'hidden',
    busyWord: null,
    presentationId: p.id,
    isTemplate: false,
    deletedAt: null,
    updatedAt: at,
    calendarId: await firstCalendar(tx),
  });
}

/** A presentation renamed: its event, out of the trash, takes the name as its title (Lars, 2026-11-29: one name). */
export async function titleFollowsName(tx: Tx, presentationId: string, at: number, ctx: MutatorCtx) {
  const [p] = await tx.select({ name: presentations.name }).from(presentations).where(and(eq(presentations.id, presentationId), eq(presentations.isTemplate, false)));
  if (!p) return;
  const linked = and(eq(events.presentationId, presentationId), eq(events.isTemplate, false), isNull(events.deletedAt));
  await updateLinkedEvents(tx, linked, { title: p.name.slice(0, EVENT_LIMITS.title), updatedAt: at }, ctx);
}

/**
 * Writes `set` to the events of a presentation that `where` picks, each a rental only for one who may change it: the
 * one way a presentation's change reaches its events (finding 13 of docs/security-review.md).
 */
export async function updateLinkedEvents(tx: Tx, where: SQL | undefined, set: Partial<typeof events.$inferInsert>, ctx: MutatorCtx) {
  // The link itself is not in an event's history; what the event holds, its title, is (event-versions.ts).
  const holds = 'title' in set;
  for (const e of await tx.select({ id: events.id, renter: events.renter }).from(events).where(where)) {
    await requireRentalRight(tx, e.renter, ctx);
    if (holds) await keepEventVersion(tx, e.id, ctx);
  }
  await tx.update(events).set(set).where(where);
}
