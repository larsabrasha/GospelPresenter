import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { eventFollowsPresentation } from './event-link.ts';
import { presentationItems, presentations } from '../schema.ts';
import { id, LIMITS, MutationError, name, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { changedAt, eventDescription, eventLocation, eventTime, purgeRows, setDeletedAt } from './presentations.ts';

// ------------------------------------------------------------------ templates (spec 03 "Template")

/** A day of the week, 0 = Sunday … 6 = Saturday (spec 03 `ScheduledDayOfWeek`). */
const weekday = z.number().int().min(0).max(6).nullable();
const time = eventTime;
const location = eventLocation;

/**
 * The items to copy, each with the id its copy gets: the caller makes the ids
 * and names the items it saw, so the copy holds what the user copied and
 * every device makes the same rows.
 */
const copiedItems = z.array(z.object({ from: id, id })).max(LIMITS.itemsPerPresentation);

/**
 * Copies the named items of one presentation or template into another, in
 * their order there (PRES-R30, R31); an item removed meanwhile is left out.
 * A song keeps its arrangement and a slide deck its pages (D10): the pages
 * are content-addressed, so the copy names the same pictures and owns them
 * as much as the original does.
 */
async function copyItems(tx: Tx, fromId: string, toId: string, copies: z.output<typeof copiedItems>) {
  const newIds = new Map(copies.map((c) => [c.from, c.id]));
  const items = await tx
    .select()
    .from(presentationItems)
    .where(eq(presentationItems.presentationId, fromId))
    .orderBy(asc(presentationItems.sort), asc(presentationItems.id));
  let sort = 0;
  for (const item of items) {
    const itemId = newIds.get(item.id);
    if (!itemId) continue; // added after the user copied: not part of the copy
    await tx.insert(presentationItems).values({
      ...item,
      id: itemId,
      presentationId: toId,
      sort: sort++,
    });
  }
}

/** The copies' ids come from the client: one taken by an item, or named twice, is a refusal before anything is written. */
async function refuseTakenIds(tx: Tx, copies: z.output<typeof copiedItems>) {
  const ids = copies.map((c) => c.id);
  if (new Set(ids).size < ids.length) throw new MutationError('invalid-args', 'two copies with one id');
  // The ids as one JSON value: a Durable Object binds at most 100 values a statement, and a copy may have 100 items.
  const [taken] = await tx
    .select({ id: presentationItems.id })
    .from(presentationItems)
    .where(sql`${presentationItems.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`);
  if (taken) throw new MutationError('invalid-args', `item id ${taken.id} is taken`);
}

async function exists(tx: Tx, presentationId: string): Promise<boolean> {
  const [p] = await tx.select({ id: presentations.id }).from(presentations).where(eq(presentations.id, presentationId));
  return !!p;
}

export const createTemplateArgs = z.object({ id, name, weekday: weekday.optional(), time: time.optional(), location: location.optional() });
/** "Skapa mall" on the templates page (spec 03 screen 3): an empty template. */
export async function createTemplate(tx: Tx, a: z.output<typeof createTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  await tx
    .insert(presentations)
    .values({ id: a.id, name: a.name, isTemplate: true, weekday: a.weekday ?? null, time: a.time ?? null, location: a.location ?? null, updatedAt: changedAt(ctx) })
    .onConflictDoNothing();
}

export const updateTemplateArgs = z.object({ id, name: name.optional(), weekday: weekday.optional(), time: time.optional(), location: location.optional() });
/** The template's details dialog (spec 03 2a): sets the fields it names; null clears one. */
export async function updateTemplate(tx: Tx, a: z.output<typeof updateTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  const { id: templateId, ...fields } = a;
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length) {
    await tx
      .update(presentations)
      .set({ ...set, updatedAt: changedAt(ctx) })
      .where(and(eq(presentations.id, templateId), eq(presentations.isTemplate, true)));
  }
}

export const saveAsTemplateArgs = z.object({ id, presentationId: id, name, items: copiedItems });
/**
 * "Spara som mall" (PRES-R31): a new template with the presentation's items
 * and theme, and no weekly slot. Its slide decks go along (D10).
 */
export async function saveAsTemplate(tx: Tx, a: z.output<typeof saveAsTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  if (await exists(tx, a.id)) return; // a replay of a save that already landed
  const [source] = await tx.select({ themeId: presentations.themeId }).from(presentations).where(eq(presentations.id, a.presentationId));
  if (!source) throw new MutationError('not-found', 'presentation not found');
  await refuseTakenIds(tx, a.items);
  await tx.insert(presentations).values({ id: a.id, name: a.name, isTemplate: true, themeId: source.themeId, updatedAt: changedAt(ctx) });
  await copyItems(tx, a.presentationId, a.id, a.items);
}

export const createFromTemplateArgs = z.object({
  id,
  templateId: id,
  name,
  eventDate: z.iso.date().nullable().optional(),
  time: time.optional(),
  location: location.optional(),
  description: eventDescription.optional(),
  items: copiedItems,
  /** When it was made: the template's "last used" (PRES-R30). */
  at: z.number().int(),
});
/** What a presentation made from a template takes besides its items. */
type FromTemplate = { id: string; templateId: string; name: string; eventDate: string | null; time: string | null; location: string | null; description?: string | null; at: number };

/** Template `templateId`, if it is there and out of the trash (PRES-R23). */
async function usableTemplate(tx: Tx, templateId: string) {
  const [template] = await tx
    .select({ name: presentations.name, themeId: presentations.themeId, deletedAt: presentations.deletedAt })
    .from(presentations)
    .where(and(eq(presentations.id, templateId), eq(presentations.isTemplate, true)));
  return template && template.deletedAt === null ? template : undefined;
}

/** The presentation, its items copied, and the template's "last used" (PRES-R30). */
async function insertFromTemplate(tx: Tx, a: FromTemplate, themeId: string | null, items: z.output<typeof copiedItems>, ctx: MutatorCtx) {
  await refuseTakenIds(tx, items);
  await tx.insert(presentations).values({
    id: a.id,
    name: a.name,
    eventDate: a.eventDate,
    time: a.time,
    location: a.location,
    description: a.description ?? null,
    themeId,
    updatedAt: changedAt(ctx),
  });
  await copyItems(tx, a.templateId, a.id, items);
  await tx.update(presentations).set({ lastUsedAt: a.at }).where(eq(presentations.id, a.templateId));
}

/**
 * A new presentation from a template (PRES-R30): its items, in order, and
 * its theme. A template in the trash cannot be used (PRES-R23).
 */
export async function createFromTemplate(tx: Tx, a: z.output<typeof createFromTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  requirePermission(ctx, 'ViewTemplates'); // PRES-R5
  if (await exists(tx, a.id)) return;
  const template = await usableTemplate(tx, a.templateId);
  if (!template) throw new MutationError('not-found', 'Template not found.');
  const fields = { ...a, eventDate: a.eventDate ?? null, time: a.time ?? null, location: a.location ?? null };
  await insertFromTemplate(tx, fields, template.themeId, a.items, ctx);
  if (a.eventDate) await eventFollowsPresentation(tx, a.id, changedAt(ctx), ctx);
}

/**
 * An event's presentation from a template (docs/planning.md, "Templates"): every item it has, each copy's id
 * `{id}~{item id}`, the same on every device; named `name`, or the template's name when that is blank. False, and
 * nothing made, when the template is gone or in the trash or the id is taken. The caller links it to its event.
 */
export async function copyTemplate(tx: Tx, a: FromTemplate, ctx: MutatorCtx): Promise<boolean> {
  requirePermission(ctx, 'ManagePresentations');
  requirePermission(ctx, 'ViewTemplates');
  const template = await usableTemplate(tx, a.templateId);
  if (!template || (await exists(tx, a.id))) return false;
  const items = await tx.select({ id: presentationItems.id }).from(presentationItems).where(eq(presentationItems.presentationId, a.templateId));
  const copies = items.map((item) => ({ from: item.id, id: `${a.id}~${item.id}` }));
  await insertFromTemplate(tx, { ...a, name: a.name.trim() || template.name }, template.themeId, copies, ctx);
  return true;
}

export const trashTemplateArgs = z.object({ id, at: z.number().int() });
export async function trashTemplate(tx: Tx, a: z.output<typeof trashTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  await setDeletedAt(tx, a.id, true, a.at);
}

export const restoreTemplateArgs = z.object({ id });
export async function restoreTemplate(tx: Tx, a: z.output<typeof restoreTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  await setDeletedAt(tx, a.id, true, null);
}

export const purgeTemplateArgs = z.object({ id });
/** Permanent delete: only of a template in the trash where this runs. Presentations made from it keep their copies. */
export async function purgeTemplate(tx: Tx, a: z.output<typeof purgeTemplateArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManageTemplates');
  await purgeRows(tx, a.id, true);
}
