import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { EVENT_LIMITS } from '../calendar.ts';
import { RENTALS_SETTING } from '../mutation.ts';
import { can } from '../permissions.ts';
import { events, orgSettings } from '../schema.ts';
import { id, MutationError, optionalText, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { keepEventVersion } from './event-versions.ts';

// Uthyrning (docs/planning.md, "Rentals"; Lars, 2026-11-30): an experiment a Superadmin turns on for one church. While
// it is on, an event with a renter is a rental, and only an Admin makes one or changes it (`editable` in events.ts asks
// here, and so do a presentation's changes that reach its event, event-link.ts, and the trash's purge); while it is off, nothing of it shows and nothing of it is changed, and what was written stays.

/** Whether the church has the experiment on. */
export async function rentalsOn(tx: Tx): Promise<boolean> {
  const [row] = await tx.select({ value: orgSettings.value }).from(orgSettings).where(eq(orgSettings.id, RENTALS_SETTING));
  return row?.value === 'on';
}

/** Whether the caller may change an event of `renter`: a rental of a church with the experiment on only an Admin. */
export async function mayChangeRental(tx: Tx, renter: string | null | undefined, ctx: MutatorCtx): Promise<boolean> {
  return renter === null || renter === undefined || can(ctx.role, 'ManageRentals') || !(await rentalsOn(tx));
}

/** A rental of a church with the experiment on asks for an Admin; anything else, nothing more. */
export async function requireRentalRight(tx: Tx, renter: string | null | undefined, ctx: MutatorCtx) {
  if (!(await mayChangeRental(tx, renter, ctx))) requirePermission(ctx, 'ManageRentals');
}

export const setRentalsArgs = z.object({ on: z.boolean() });
/** The experiment on or off for the church: a Superadmin's, in superadminläge. */
export async function setRentals(tx: Tx, a: z.output<typeof setRentalsArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageOrganizations');
  const value = a.on ? 'on' : 'off';
  await tx.insert(orgSettings).values({ id: RENTALS_SETTING, value }).onConflictDoUpdate({ target: orgSettings.id, set: { value } });
}

export const setEventRentalArgs = z.object({
  id,
  /** Who rents it, blank while unnamed; null makes it no rental, and takes the contact away with it. */
  renter: z.string().trim().max(EVENT_LIMITS.renter).nullable(),
  contact: optionalText(EVENT_LIMITS.renterContact).optional(),
  at: z.number().int(),
});
/** An event, or a template, made a rental or not, its renter and how to reach them: an Admin's, the experiment on. */
export async function setEventRental(tx: Tx, a: z.output<typeof setEventRentalArgs>, ctx: MutatorCtx) {
  if (!(await rentalsOn(tx))) throw new MutationError('forbidden', 'rentals are off for this organisation');
  requirePermission(ctx, 'ManageRentals');
  const [row] = await tx.select({ isTemplate: events.isTemplate }).from(events).where(eq(events.id, a.id));
  if (!row) return;
  requirePermission(ctx, row.isTemplate ? 'ManageTemplates' : 'ManageEvents');
  await keepEventVersion(tx, a.id, ctx);
  const contact = a.renter === null ? { renterContact: null } : a.contact !== undefined ? { renterContact: a.contact } : {};
  await tx
    .update(events)
    .set({ renter: a.renter, ...contact, updatedAt: a.at })
    .where(eq(events.id, a.id));
}
