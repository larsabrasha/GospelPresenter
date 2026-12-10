// What an event's or a presentation's history shows (docs/planning.md, "History"): each state the server kept, newest
// first, with who changed it into that and what they changed, as Google Docs' version history has it (Lars, 2026-12-10).

/** A version as eventHistoryView and presentationHistoryView give it: the owner before `userId`'s change at `createdAt`. */
export type Version = { id: string; userId: string; createdAt: number; data: string };

/** One thing changed: what it is, and how it read before and after; empty for nothing. */
export type Change = { label: string; before: string; after: string };

/**
 * A state in the list: the version's id (null for the owner as it is now), whose change made it and when (null for
 * the oldest kept, which is only known to be from before `at`), and what that change was.
 */
export type HistoryEntry = { versionId: string | null; userId: string | null; at: number; changes: Change[] };

/** The changes found so far, and `add`, which notes one when the two texts differ. */
export function changeList() {
  const out: Change[] = [];
  const add = (label: string, before: string, after: string) => void (before !== after && out.push({ label, before, after }));
  return { out, add };
}

/**
 * The list, newest first: the owner as it is now, then each version kept. Version i holds it before the change of
 * its person at its time, so the state after it (the one before it in the list) is that person's: the newest version
 * names who made it as it is now. The oldest kept heads no change.
 */
export function versionEntries<S>(current: S, versions: readonly Version[], parse: (data: string) => S, between: (before: S, after: S) => Change[]): HistoryEntry[] {
  if (!versions.length) return [];
  const states = [current, ...versions.map((v) => parse(v.data))];
  return states.map((state, i) => {
    const versionId = i === 0 ? null : versions[i - 1]!.id;
    // The version kept before the change that made this state; the oldest state has none.
    const madeBy = versions[i];
    if (!madeBy) return { versionId, userId: null, at: versions[i - 1]!.createdAt, changes: [] };
    return { versionId, userId: madeBy.userId, at: madeBy.createdAt, changes: between(states[i + 1]!, state) };
  });
}
