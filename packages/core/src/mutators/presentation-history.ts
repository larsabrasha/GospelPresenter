import { and, eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import { parsePresentationSnapshot } from '../mutation.ts';
import { overlays, presentationItems, presentations, presentationVersions, themes } from '../schema.ts';
import { isBuiltInTheme } from '../themes.ts';
import { id, MutationError, requirePermission, type MutatorCtx, type Tx } from './base.ts';
import { eventFollowsPresentation, titleFollowsName } from './event-link.ts';
import { keepPresentationVersion } from './presentation-versions.ts';
import { ownArrangement } from './presentations.ts';

/** The theme if it is still there, built in or the church's own; else null, the organisation's default. */
async function themeNow(tx: Tx, themeId: string | null): Promise<string | null> {
  if (!themeId || isBuiltInTheme(themeId)) return themeId;
  const [own] = await tx.select({ id: themes.id }).from(themes).where(eq(themes.id, themeId));
  return own ? themeId : null;
}

/** The overlay if it is still there, else null. */
async function overlayNow(tx: Tx, overlayId: string | null): Promise<string | null> {
  if (!overlayId) return null;
  const [o] = await tx.select({ id: overlays.id }).from(overlays).where(eq(overlays.id, overlayId));
  return o ? overlayId : null;
}

export const restorePresentationVersionArgs = z.object({ presentationId: id, versionId: z.string().min(1).max(200), at: z.number().int() });
/**
 * Återställ (docs/planning.md, "History"): keeps the presentation as it is now, then gives it what the version holds:
 * its name, date, time, place, description and theme, and its running order, each item with its id, in its order,
 * those the version lacks deleted. An item whose song, picture or slide has gone for good comes back as it was, shown
 * as missing as it is today; an arrangement, overlay or theme removed since is none. The linked event follows, as it
 * follows any change to the presentation's details.
 */
export async function restorePresentationVersion(tx: Tx, a: z.output<typeof restorePresentationVersionArgs>, ctx: MutatorCtx) {
  requirePermission(ctx, 'ManagePresentations');
  const [p] = await tx.select({ isTemplate: presentations.isTemplate, deletedAt: presentations.deletedAt }).from(presentations).where(eq(presentations.id, a.presentationId));
  if (!p || p.isTemplate || p.deletedAt !== null) throw new MutationError('not-found', 'presentation not found');
  const [v] = await tx
    .select({ data: presentationVersions.data })
    .from(presentationVersions)
    .where(and(eq(presentationVersions.id, a.versionId), eq(presentationVersions.presentationId, a.presentationId)));
  if (!v) throw new MutationError('not-found', 'version not found');
  await keepPresentationVersion(tx, a.presentationId, ctx, true);
  const snap = parsePresentationSnapshot(v.data);
  const { name, eventDate, time, location, description } = snap;
  await tx
    .update(presentations)
    .set({ name, eventDate, time, location, description, themeId: await themeNow(tx, snap.themeId), updatedAt: a.at })
    .where(eq(presentations.id, a.presentationId));

  const itemIds = snap.items.map((i) => i.id);
  const own = eq(presentationItems.presentationId, a.presentationId);
  await tx.delete(presentationItems).where(and(own, itemIds.length ? notInArray(presentationItems.id, itemIds) : undefined));
  for (const [sort, item] of snap.items.entries()) {
    const arrangementId = item.type === 'song' ? await ownArrangement(tx, item.sourceId, item.arrangementId) : null;
    const set = { ...item, presentationId: a.presentationId, sort, arrangementId, overlayId: await overlayNow(tx, item.overlayId) };
    await tx.insert(presentationItems).values(set).onConflictDoUpdate({ target: presentationItems.id, set });
  }
  await eventFollowsPresentation(tx, a.presentationId, a.at, ctx);
  await titleFollowsName(tx, a.presentationId, a.at, ctx);
}
