import type { LiveChange, LivePointer, LivePointerChange, LiveSessionInfo } from '@gp/core';
import type { LiveControl, LiveLink } from './remote.ts';

/** How long a controller waits for the owner's echo before it warns (spec 04 §2). */
const CONFIRM_MS = 2000;

/**
 * A session elsewhere, driven from here: it shows what the owner last
 * reported, except that a click shows at once (optimistic) until the echo.
 * Each click that may not have reached the screen is told (issue 73):
 * `onUnconfirmed` when the owner has not confirmed it within 2 s, and
 * `onNotSent` at once when there is no contact, which changes nothing here.
 */
export class RemoteControl implements LiveControl {
  /** The clicks sent and not yet confirmed, oldest first; the newest is what shows. */
  private pending: { change: LiveChange; at: number }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private link: LiveLink,
    readonly sessionId: string,
    private onUnconfirmed: () => void,
    private onNotSent: () => void,
  ) {}

  private session(): LiveSessionInfo | undefined {
    return this.link.sessions.find((s) => s.id === this.sessionId);
  }

  get pointer(): LivePointer {
    const s = this.session();
    const reported = s?.pointer ?? { itemId: null, partIndex: 0, black: false, overlayId: null, rev: 0 };
    const newest = this.pending.at(-1);
    const shown = newest && !matches(reported, newest.change) ? { ...reported, ...newest.change } : reported;
    return {
      presentationId: s?.presentationId ?? null,
      itemId: shown.itemId,
      partIndex: shown.partIndex,
      black: shown.black,
      overlayId: shown.overlayId ?? null,
      rev: reported.rev,
    };
  }

  set(change: LivePointerChange) {
    const now = this.pointer;
    const next: LiveChange = { itemId: change.itemId ?? now.itemId, partIndex: change.partIndex ?? now.partIndex, black: change.black ?? now.black };
    if (change.itemId === null) next.itemId = null;
    // Only a toggle names the overlay; the owner applies an item's own (`applyLiveChange`).
    if (change.overlayId !== undefined) {
      next.overlayId = change.overlayId;
      if (change.overlayId) next.black = false; // as the owner does: showing an overlay ends the black screen
    }
    if (!this.link.command(this.sessionId, next)) return this.onNotSent();
    this.pending.push({ change: next, at: Date.now() });
    this.wait();
    this.notifySelf();
  }

  /** The owner's echo settles the click it shows, and those before it. */
  private settle() {
    const reported = this.session()?.pointer;
    const shown = reported ? this.pending.findLastIndex((p) => matches(reported, p.change)) : -1;
    if (shown < 0) return;
    this.pending.splice(0, shown + 1);
    this.wait();
  }

  /**
   * Waits for the oldest click's echo, each its own 2 s from the click: clicks closer than that neither put the
   * warning off nor bring one on while the owner answers each. Without its echo, those after it are let go as well.
   */
  private wait() {
    clearTimeout(this.timer);
    const oldest = this.pending[0];
    if (!oldest) return;
    this.timer = setTimeout(() => {
      this.settle();
      if (this.pending[0] === oldest) {
        this.pending = [];
        this.onUnconfirmed();
      }
      this.notifySelf();
    }, oldest.at + CONFIRM_MS - Date.now());
  }

  private selfListeners = new Set<(p: LivePointer) => void>();
  private notifySelf() {
    for (const fn of this.selfListeners) fn(this.pointer);
  }

  subscribe(fn: (p: LivePointer) => void): () => void {
    this.selfListeners.add(fn);
    const off = this.link.subscribe(() => {
      this.settle();
      fn(this.pointer);
    });
    fn(this.pointer);
    return () => {
      this.selfListeners.delete(fn);
      off();
    };
  }

  dispose() {
    clearTimeout(this.timer);
  }
}

/**
 * Ends a session from its controller's page: a kiosk's presenting (LIVE-R56), or one whose owner is gone (LIVE-R50).
 * `ended` once the server's list no longer has it showing what it showed: until then the screen may go on. Not within
 * 2 s: `unconfirmed`, and nothing more is said. Returns how to stop listening.
 */
export function endSession(link: LiveLink, sessionId: string, on: { ended: () => void; unconfirmed: () => void; notSent: () => void }): () => void {
  const showing = () => link.sessions.find((s) => s.id === sessionId)?.presentationId ?? null;
  const shown = showing();
  if (!link.endControlled(sessionId)) {
    on.notSent();
    return () => undefined;
  }
  const stop = () => {
    clearTimeout(timer);
    off();
  };
  const timer = setTimeout(() => {
    stop();
    on.unconfirmed();
  }, CONFIRM_MS);
  const off = link.subscribe(() => {
    if (showing() === shown) return;
    stop();
    on.ended();
  });
  return stop;
}

/** Whether a report shows what a command asked for; the overlay counts only when the command named one. */
function matches(p: LiveChange, c: LiveChange): boolean {
  return p.itemId === c.itemId && p.partIndex === c.partIndex && p.black === c.black && (c.overlayId === undefined || p.overlayId === c.overlayId);
}
