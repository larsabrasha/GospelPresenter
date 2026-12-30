import type { LiveChange, LivePointer, LivePointerChange, LiveSessionInfo } from '@gp/core';
import type { LiveControl, LiveLink } from './remote.ts';

/** How long a controller waits for the owner's echo before it warns (spec 04 §2). */
const CONFIRM_MS = 2000;

/**
 * A session elsewhere, driven from here: it shows what the owner last
 * reported, except that a click shows at once (optimistic) until the echo.
 * If the owner has not confirmed within 2 s, `onUnconfirmed` is called once.
 */
export class RemoteControl implements LiveControl {
  private pending: { change: LiveChange; at: number } | null = null;
  private warned = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private link: LiveLink,
    readonly sessionId: string,
    private onUnconfirmed: () => void,
  ) {}

  private session(): LiveSessionInfo | undefined {
    return this.link.sessions.find((s) => s.id === this.sessionId);
  }

  get pointer(): LivePointer {
    const s = this.session();
    const reported = s?.pointer ?? { itemId: null, partIndex: 0, black: false, overlayId: null, rev: 0 };
    const shown = this.pending && !matches(reported, this.pending.change) ? { ...reported, ...this.pending.change } : reported;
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
    this.pending = { change: next, at: Date.now() };
    this.link.command(this.sessionId, next);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const s = this.session();
      if (this.pending && (!s || !matches(s.pointer, this.pending.change)) && !this.warned) {
        this.warned = true; // once (spec 04 §2)
        this.onUnconfirmed();
      }
      this.pending = null;
      this.notifySelf();
    }, CONFIRM_MS);
    this.notifySelf();
  }

  private selfListeners = new Set<(p: LivePointer) => void>();
  private notifySelf() {
    for (const fn of this.selfListeners) fn(this.pointer);
  }

  subscribe(fn: (p: LivePointer) => void): () => void {
    this.selfListeners.add(fn);
    const off = this.link.subscribe(() => {
      const s = this.session();
      if (this.pending && s && matches(s.pointer, this.pending.change)) this.pending = null; // the echo settles it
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

/** Whether a report shows what a command asked for; the overlay counts only when the command named one. */
function matches(p: LiveChange, c: LiveChange): boolean {
  return p.itemId === c.itemId && p.partIndex === c.partIndex && p.black === c.black && (c.overlayId === undefined || p.overlayId === c.overlayId);
}
