// Whether a device's sync has stood still too long, for the server's log (docs/cloudflare.md, "Logs"; spec 06
// SYNC-R49): a pure rule the shell gives the sync's status once a minute, and which answers with a report when a limit
// is reached and again when sync works. What the user sees is sync-status.ts, and is not changed by this.

const MINUTE = 60_000;

/** Why sync stands still, the first that holds, and how long before it is told: two of the backstop polls (SYNC-R43), more for a long upload. */
const CAUSES = {
  /** The server wants a newer app. */
  'update-required': 10 * MINUTE,
  offline: 10 * MINUTE,
  /** The server is reached, and answers each sync with an error. */
  failing: 10 * MINUTE,
  /** Changes wait and nothing is sending them. */
  waiting: 10 * MINUTE,
  /** One sync goes on and on. */
  busy: 30 * MINUTE,
} as const;
export type StallCause = keyof typeof CAUSES;
export const isStallCause = (s: string): s is StallCause => Object.hasOwn(CAUSES, s);

/** Longer than this between two samples is a computer that slept: that time is not counted. */
const ASLEEP_MS = 3 * MINUTE;
/** A device tells of one stop an hour. */
const APART_MS = 60 * MINUTE;

/** The sync's status at one moment, as the shell has it. */
export interface SyncSample {
  at: number;
  connected: boolean;
  syncing: boolean;
  pending: number;
  failedRuns: number;
  updateRequired: boolean;
  /** The server refuses the device's credentials: signed out, which is no fault. */
  signedOut: boolean;
}

/** A stop under way: the time awake under each cause since sync last worked, and what was told of it. */
export interface Stall {
  at: number;
  awake: Partial<Record<StallCause, number>>;
  told: StallCause | null;
}

export interface StallReport {
  kind: 'sync-stalled' | 'sync-resumed';
  cause: StallCause;
  /** How long sync has stood still, awake. */
  minutes: number;
  pending: number;
}

function causeOf(s: SyncSample): StallCause | null {
  if (s.updateRequired) return 'update-required';
  if (!s.connected) return 'offline';
  if (s.syncing) return s.failedRuns > 0 ? 'failing' : 'busy';
  if (s.failedRuns > 0) return 'failing';
  return s.pending > 0 ? 'waiting' : null;
}

/**
 * The stop after `sample` (null while sync works), and what to tell. `lastTold` is when this device last told of a stop,
 * in whichever tab: within the hour the stop is told once the hour is over, if it still stands. Each cause is counted
 * apart, so a device that goes between two of them is told all the same, and a long upload's end is not taken for changes left waiting.
 */
export function syncStall(stall: Stall | null, sample: SyncSample, lastTold: number | null): { stall: Stall | null; report: StallReport | null } {
  if (sample.signedOut) return { stall: null, report: null };
  const cause = causeOf(sample);
  const minutes = (awake: Stall['awake']) => Math.round(Object.values(awake).reduce((sum, ms) => sum + ms, 0) / MINUTE);
  const { at, pending } = sample;
  if (cause === null) {
    return { stall: null, report: stall?.told ? { kind: 'sync-resumed', cause: stall.told, minutes: minutes(stall.awake), pending } : null };
  }
  const since = stall ? at - stall.at : 0;
  const counted = since > 0 && since <= ASLEEP_MS ? since : 0;
  const awake = { ...stall?.awake, [cause]: (stall?.awake[cause] ?? 0) + counted };
  const recent = lastTold !== null && at >= lastTold && at - lastTold < APART_MS;
  if (stall?.told || awake[cause]! < CAUSES[cause] || recent) return { stall: { at, awake, told: stall?.told ?? null }, report: null };
  return { stall: { at, awake, told: cause }, report: { kind: 'sync-stalled', cause, minutes: minutes(awake), pending } };
}
