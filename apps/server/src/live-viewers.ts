import { MAX_VIEWERS, type WatchEvent } from '@gp/core';

// The streams that follow an organisation's outputs (spec 04 §5, §6): public viewers and paired screens. In memory: a
// viewer reconnects if the process restarts, and a saved screen that showed something is awaited until it has.

/** One public viewer's stream (LIVE-R35): it only ever needs the newest event. */
export interface Viewer {
  send(e: WatchEvent): void;
  close(): void;
}

/**
 * How long a saved screen whose stream dropped stays switched on: a TV whose
 * Wi-Fi blinks reconnects within it; a page that closed is off after it (LIVE-A20).
 */
export const SCREEN_GRACE_MS = 15_000;

/** How often at most the viewer counts go out (LIVE-R36), with a trailing update. */
const COUNT_THROTTLE_MS = 2000;

/** How many streams one address may hold on a screen's output: a few TVs behind one router; a newer one takes the oldest's place. */
export const SCREEN_STREAMS_PER_ADDRESS = 10;

/** A stream on an output: the code it came in by, whether it is a paired screen, and the address it came from (`addressPrefix`). */
export interface Watching {
  viewer: Viewer;
  code: string;
  screen: boolean;
  address: string;
}

export class OutputViewers {
  /** By output, by viewer id. */
  private byOutput = new Map<string, Map<string, Watching>>();
  /**
   * Saved screens whose last stream dropped, waiting out SCREEN_GRACE_MS. The
   * entry is its own mark: a timer whose entry was replaced (the screen came
   * back and dropped again) does nothing.
   */
  private dropped = new Map<string, { timer: unknown }>();
  /**
   * Saved screens bound to a session as the server started, not heard from yet (LIVE-R24): who was connected went with
   * the process, so they count as online until the session's owner is back (`ownerBack`), which starts their grace.
   */
  private awaited: Set<string>;
  private countTimer: ReturnType<typeof setTimeout> | null = null;
  private countDue = false;

  constructor(
    /** The viewer counts changed: the operators hear it (`changed` throttles). */
    private onCounts: () => void,
    /** A saved screen stayed away SCREEN_GRACE_MS: it is switched off. */
    private onScreenGone: (displayId: string) => void,
    /** Runs `fn` after `ms`, in the organisation's queue (LiveHub's `later`). */
    private later: (fn: () => void, ms: number) => unknown,
    /** The saved screens bound to a session now, and which (live-bind.ts `boundScreens`). */
    private bound: () => { displayId: string; sessionId: string }[],
  ) {
    this.awaited = new Set(bound().map((b) => b.displayId));
  }

  /**
   * Adds a stream (LIVE-R36): at most MAX_VIEWERS per output, but one already known (a reload, a reconnect) replaces
   * its old stream and is never refused. A full output still lets a viewer in in place of the oldest stream of the
   * address that holds the most, when that is its own address or one holding more than its own would: one link holder
   * cannot keep the others out. A screen is never refused; one address holds at most SCREEN_STREAMS_PER_ADDRESS on
   * its output, the newest in place of the oldest. A stream that gives way is told `full`. False, with the viewer
   * told and closed, when it is one too many.
   */
  add(displayId: string, viewerId: string, w: Watching): boolean {
    let set = this.byOutput.get(displayId);
    if (!set) this.byOutput.set(displayId, (set = new Map()));
    const old = set.get(viewerId);
    const giving = old ? null : w.screen ? oldestOver(set, w.address, SCREEN_STREAMS_PER_ADDRESS) : crowdedOut(set, w.address);
    if (giving === false) {
      w.viewer.send({ type: 'full' });
      w.viewer.close();
      return false;
    }
    if (giving) {
      const gone = set.get(giving)!;
      set.delete(giving);
      gone.viewer.send({ type: 'full' });
      gone.viewer.close();
    }
    set.delete(viewerId); // a reconnect counts as the newest
    set.set(viewerId, w);
    const pending = this.dropped.get(displayId);
    if (pending) clearTimeout(pending.timer as ReturnType<typeof setTimeout>); // back within the grace
    this.dropped.delete(displayId);
    this.awaited.delete(displayId);
    old?.viewer.close();
    return true;
  }

  /**
   * A stream that was there before the object slept (a hibernated Durable Object, worker-viewers.ts): back in the
   * list as it was, oldest first as the caller passes them, with nothing sent and no one told.
   */
  restore(displayId: string, viewerId: string, w: Watching): void {
    let set = this.byOutput.get(displayId);
    if (!set) this.byOutput.set(displayId, (set = new Map()));
    set.set(viewerId, w);
    this.awaited.delete(displayId);
  }

  /**
   * The owner of `sessionId` reported, and what it switched off is unbound: the screens still awaited for it get
   * SCREEN_GRACE_MS to come. Not from the start: a timer would keep a Durable Object awake, and a screen switched
   * off while the server was away must not be let go and bound again (`rejoinScreen`) before its owner has said so.
   */
  ownerBack(sessionId: string): void {
    for (const b of this.stillAwaited().filter((x) => x.sessionId === sessionId)) {
      this.awaited.delete(b.displayId);
      this.startGrace(b.displayId);
    }
  }

  /** Those awaited that a session still shows on: one let go meanwhile (its session ended, it was deleted) is not. */
  private stillAwaited() {
    return this.awaited.size ? this.bound().filter((b) => this.awaited.has(b.displayId)) : [];
  }

  /**
   * A stream ended. Only that stream: a newer one under the same id stays (false). A saved screen left with none is
   * switched off (LIVE-R24, LIVE-A20) once it has not come back for SCREEN_GRACE_MS.
   */
  remove(displayId: string, viewerId: string, viewer: Viewer, isSavedScreen: () => boolean): boolean {
    const set = this.byOutput.get(displayId);
    if (set?.get(viewerId)?.viewer !== viewer) return false;
    set.delete(viewerId);
    if (!set.size && !this.dropped.has(displayId) && isSavedScreen()) this.startGrace(displayId);
    return true;
  }

  /** Switches a saved screen with no stream off (`onScreenGone`), unless one comes within SCREEN_GRACE_MS. */
  private startGrace(displayId: string): void {
    const mark: { timer: unknown } = { timer: null };
    this.dropped.set(displayId, mark);
    mark.timer = this.later(() => {
      if (this.dropped.get(displayId) !== mark) return;
      this.dropped.delete(displayId);
      if (this.count(displayId) === 0) this.onScreenGone(displayId);
    }, SCREEN_GRACE_MS);
  }

  /** The streams on an output. */
  of(displayId: string): Watching[] {
    return [...(this.byOutput.get(displayId)?.values() ?? [])];
  }

  count(displayId: string): number {
    return this.byOutput.get(displayId)?.size ?? 0;
  }

  /** A saved screen is online while a page follows it, for SCREEN_GRACE_MS after the last one dropped, and while it is awaited. */
  online(displayId: string): boolean {
    return this.count(displayId) > 0 || this.dropped.has(displayId) || this.stillAwaited().some((b) => b.displayId === displayId);
  }

  /** Every output that is online, by id. */
  onlineIds(): string[] {
    const followed = [...this.byOutput].filter(([, set]) => set.size > 0).map(([id]) => id);
    return [...new Set([...followed, ...this.dropped.keys(), ...this.stillAwaited().map((b) => b.displayId)])].toSorted();
  }

  /** Ends every stream on an output, each told `last` first (a temporary screen let go). */
  closeAll(displayId: string, last: WatchEvent): void {
    for (const w of this.of(displayId)) {
      w.viewer.send(last);
      w.viewer.close();
    }
    this.byOutput.delete(displayId);
  }

  /** Ends the streams `stale` picks (an output deleted, or given a new code). */
  closeIf(stale: (displayId: string, w: Watching, all: Watching[]) => boolean): void {
    for (const [displayId, set] of this.byOutput) {
      const all = [...set.values()];
      for (const [viewerId, w] of set) {
        if (!stale(displayId, w, all)) continue;
        set.delete(viewerId);
        w.viewer.close();
      }
    }
  }

  /** Viewer counts reach the operators at most every 2 s: at once, then one trailing update (LIVE-R36). */
  changed(): void {
    if (this.countTimer) {
      this.countDue = true;
      return;
    }
    this.onCounts();
    this.countTimer = setTimeout(() => {
      this.countTimer = null;
      if (!this.countDue) return;
      this.countDue = false;
      this.changed();
    }, COUNT_THROTTLE_MS);
  }

  /** Stops the timers: the database is about to close. */
  dispose(): void {
    for (const d of this.dropped.values()) clearTimeout(d.timer as ReturnType<typeof setTimeout>);
    this.dropped.clear();
    if (this.countTimer) clearTimeout(this.countTimer);
    this.countTimer = null;
    this.countDue = false;
  }
}

/** The oldest stream of `address` when it already holds `most`; null while it holds fewer. */
function oldestOver(set: Map<string, Watching>, address: string, most: number): string | null {
  const own = [...set].filter(([, w]) => w.address === address);
  return own.length >= most ? own[0]![0] : null;
}

/**
 * Room on a public output for a viewer from `address`: null while it is not full; when it is, the oldest stream of the
 * address holding the most (its own on a tie), if that is its own or holds more than its own would; else false.
 */
function crowdedOut(set: Map<string, Watching>, address: string): string | null | false {
  if (set.size < MAX_VIEWERS) return null;
  const counts = new Map<string, number>();
  for (const w of set.values()) counts.set(w.address, (counts.get(w.address) ?? 0) + 1);
  const own = counts.get(address) ?? 0;
  let [most, top] = [address, own];
  for (const [a, n] of counts) if (n > top) [most, top] = [a, n];
  // The set is full, so an address with none of it is always outnumbered: `most` is its own only when it holds some.
  if (most !== address && top <= own + 1) return false;
  return oldestOver(set, most, top);
}
