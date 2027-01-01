import { HISTORY_DAYS } from '../mutation.ts';
import type { MutatorCtx } from './base.ts';

/** The day before which an event's or a dated presentation's history goes: HISTORY_DAYS before `now`'s, `YYYY-MM-DD`. */
export const historyCutoff = (now: number) => new Date(now - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);

// What a song's history and an event's share (history.ts, event-versions.ts): when the server keeps a version of a
// row before a change, its id, and how many stay. Each table is reached through `VersionRows`, so the rule is one.

/** A kept version's table, as one owner's versions in it: the song's, or the event's. */
export interface VersionRows {
  /** The newest version: whose change it was kept before, when, and what it holds. */
  newest(): Promise<{ userId: string; createdAt: number; data: string } | undefined>;
  /** Whether a version of this id is there, of any owner. */
  has(versionId: string): Promise<boolean>;
  /** Every version's id, newest first. */
  ids(): Promise<string[]>;
  insert(version: { id: string; userId: string; createdAt: number; data: string }): Promise<void>;
  remove(versionId: string): Promise<void>;
}

/**
 * Keeps `data`, the owner as it is now, before a change: on the server only (`ctx.now`). None when the newest version
 * holds the same, nor, unless `always`, when the same person (`anyones`: whoever it was) kept the newest under `windowMs`
 * ago; the oldest beyond `limit` go. The id is `{owner}@{time}`, a number after it when that is taken, and `mark` last.
 */
export async function keepVersion(
  rows: VersionRows,
  ownerId: string,
  data: string,
  ctx: MutatorCtx,
  rules: { limit: number; windowMs: number; always?: boolean; anyones?: boolean; mark?: string },
) {
  if (ctx.now === undefined) return;
  const now = ctx.now;
  const newest = await rows.newest();
  if (newest?.data === data) return;
  if (newest && !rules.always && (rules.anyones || newest.userId === ctx.userId) && now - newest.createdAt < rules.windowMs) return;
  const mark = rules.mark ?? '';
  let versionId = `${ownerId}@${now}${mark}`;
  for (let n = 2; await rows.has(versionId); n++) versionId = `${ownerId}@${now}:${n}${mark}`;
  await rows.insert({ id: versionId, userId: ctx.userId, createdAt: now, data });
  for (const id of (await rows.ids()).slice(rules.limit)) await rows.remove(id);
}
