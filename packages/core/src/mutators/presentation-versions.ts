import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import { HISTORY_VERSION_LIMIT, SONG_VERSION_WINDOW_MS, type PresentationSnapshot } from '../mutation.ts';
import { presentationItems, presentations, presentationVersions } from '../schema.ts';
import type { MutatorCtx, Tx } from './base.ts';
import { historyCutoff, keepVersion, type VersionRows } from './versions.ts';

// A presentation's history (docs/planning.md, "History"; Lars, 2026-12-10), kept as an event's (event-versions.ts):
// before the server runs a change to a presentation's details, theme or running order, it keeps the presentation as it
// was. One person's changes within 30 minutes of the newest version make no new one, someone else's do. A template,
// one in the trash, and one whose date is more than HISTORY_DAYS past keep none; one without a date keeps its history,
// at most HISTORY_VERSION_LIMIT. Clients do not write versions.

/** The presentation as it is where this runs, or null for one not there. Keys in a fixed order, so equal ones give equal JSON. */
async function presentationSnapshot(tx: Tx, presentationId: string): Promise<PresentationSnapshot | null> {
  const [p] = await tx.select().from(presentations).where(eq(presentations.id, presentationId));
  if (!p) return null;
  const items = await tx.select().from(presentationItems).where(eq(presentationItems.presentationId, presentationId)).orderBy(asc(presentationItems.sort), asc(presentationItems.id));
  return {
    name: p.name,
    eventDate: p.eventDate,
    time: p.time,
    location: p.location,
    description: p.description,
    themeId: p.themeId,
    items: items.map((i) => ({ id: i.id, type: i.type, title: i.title, sourceId: i.sourceId, arrangementId: i.arrangementId, content: i.content, overlayId: i.overlayId, note: i.note })),
  };
}

/**
 * Keeps the presentation as it is now, before a change: on the server only (`ctx.now`). Unless `always` (a restore),
 * none when the same person kept the newest under 30 minutes ago. First, the history of every presentation dated
 * before the cutoff goes.
 */
export async function keepPresentationVersion(tx: Tx, presentationId: string, ctx: MutatorCtx, always = false) {
  if (ctx.now === undefined) return;
  const cutoff = historyCutoff(ctx.now);
  const past = tx.select({ id: presentations.id }).from(presentations).where(lt(presentations.eventDate, cutoff));
  await tx.delete(presentationVersions).where(inArray(presentationVersions.presentationId, past));
  const [row] = await tx.select({ isTemplate: presentations.isTemplate, deletedAt: presentations.deletedAt, eventDate: presentations.eventDate }).from(presentations).where(eq(presentations.id, presentationId));
  if (!row || row.isTemplate || row.deletedAt !== null || (row.eventDate !== null && row.eventDate < cutoff)) return;
  const snapshot = await presentationSnapshot(tx, presentationId);
  if (!snapshot) return;
  const own = eq(presentationVersions.presentationId, presentationId);
  const ordered = () => tx.select({ id: presentationVersions.id, userId: presentationVersions.userId, createdAt: presentationVersions.createdAt, data: presentationVersions.data }).from(presentationVersions).where(own).orderBy(desc(presentationVersions.createdAt), desc(presentationVersions.id));
  const rows: VersionRows = {
    newest: async () => (await ordered().limit(1))[0],
    has: async (versionId) => (await tx.select({ id: presentationVersions.id }).from(presentationVersions).where(eq(presentationVersions.id, versionId))).length > 0,
    ids: async () => (await ordered()).map((v) => v.id),
    insert: async (v) => void (await tx.insert(presentationVersions).values({ ...v, presentationId })),
    remove: async (versionId) => void (await tx.delete(presentationVersions).where(and(own, eq(presentationVersions.id, versionId)))),
  };
  await keepVersion(rows, presentationId, JSON.stringify(snapshot), ctx, { limit: HISTORY_VERSION_LIMIT, windowMs: SONG_VERSION_WINDOW_MS, always });
}
