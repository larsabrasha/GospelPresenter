import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { EVENT_LIMITS } from '../calendar.ts';
import { calendarSubscriptions, subscribedEvents } from '../schema.ts';
import { id, limit, requirePermission, type MutatorCtx, type Tx } from './base.ts';

// The calendars the church subscribes to (docs/calendars.md, "Subscriptions"; Lars, 2026-12-13): an Admin keeps their
// name, address and colour; the server fetches each once a day and writes its events (subscriptions.ts), which nobody
// changes. A changed address forgets the events read from the one before.

const subscriptionName = z.string().trim().min(1).max(EVENT_LIMITS.calendarName);
/**
 * A web address: the device turns webcal:// and a Google Calendar link into one before it is saved. The server fetches
 * it as an import's (https only, but this machine in a test build), so an address it refuses fails there, named.
 */
const url = z
  .string()
  .trim()
  .max(EVENT_LIMITS.subscriptionUrl)
  .regex(/^https?:\/\/[^\s/?#]+[^\s]*$/i, 'a web address');
const color = z
  .number()
  .int()
  .min(0)
  .max(EVENT_LIMITS.calendarColors - 1);

export const createCalendarSubscriptionArgs = z.object({ id, name: subscriptionName, url, color, at: z.number().int() });
/** A new subscription, not yet fetched; an id already there is left alone. */
export async function createCalendarSubscription(tx: Tx, a: z.output<typeof createCalendarSubscriptionArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const [n] = await tx.select({ n: count() }).from(calendarSubscriptions);
  limit((n?.n ?? 0) >= EVENT_LIMITS.subscriptions, 'calendar subscriptions');
  await tx
    .insert(calendarSubscriptions)
    .values({ id: a.id, name: a.name, url: a.url, color: a.color, fetchedAt: null, error: null, updatedAt: a.at })
    .onConflictDoNothing();
}

export const updateCalendarSubscriptionArgs = z.object({ id, name: subscriptionName.optional(), url: url.optional(), color: color.optional(), at: z.number().int() });
/** A subscription's name, colour or address; a new address is fetched again from nothing. */
export async function updateCalendarSubscription(tx: Tx, a: z.output<typeof updateCalendarSubscriptionArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  const [s] = await tx.select().from(calendarSubscriptions).where(eq(calendarSubscriptions.id, a.id));
  if (!s) return;
  const moved = a.url !== undefined && a.url !== s.url;
  const set = {
    ...(a.name !== undefined ? { name: a.name } : {}),
    ...(a.color !== undefined ? { color: a.color } : {}),
    ...(moved ? { url: a.url, fetchedAt: null, error: null } : {}),
  };
  if (!Object.keys(set).length) return;
  await tx
    .update(calendarSubscriptions)
    .set({ ...set, updatedAt: a.at })
    .where(eq(calendarSubscriptions.id, a.id));
  if (moved) await tx.delete(subscribedEvents).where(eq(subscribedEvents.subscriptionId, a.id));
}

export const deleteCalendarSubscriptionArgs = z.object({ id });
/** A subscription gone, and its events with it. */
export async function deleteCalendarSubscription(tx: Tx, a: z.output<typeof deleteCalendarSubscriptionArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizationSettings');
  await tx.delete(subscribedEvents).where(eq(subscribedEvents.subscriptionId, a.id));
  await tx.delete(calendarSubscriptions).where(eq(calendarSubscriptions.id, a.id));
}
