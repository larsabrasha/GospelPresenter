import type { LivePointer } from './live.ts';
import type { LiveSessionInfo } from './live-protocol.ts';

// Coming back after a break (spec 04 LIVE-R24, LIVE-R50; Lars, 2026-12-14): a saved screen that was away a while is
// bound to its session again, and a device that starts again may go on with the session it left frozen.

/**
 * How long after its stream dropped a saved screen switched off for being away (SCREEN_GRACE_MS) is still bound to
 * its session again when it comes back (LIVE-R24): a TV whose Wi-Fi was gone for minutes, not one turned on next week.
 */
export const SCREEN_REJOIN_MS = 5 * 60 * 1000;

/** A saved screen switched off for being away: the session it was bound to, and when its stream dropped. */
interface AwayScreen {
  sessionId: string;
  droppedAt: number;
}

/**
 * Whether a saved screen that is back is bound to its session again (LIVE-R24): within SCREEN_REJOIN_MS of its
 * stream dropping, while that session goes on, and while no other session has taken the screen meanwhile.
 */
export function mayRejoin(away: AwayScreen, now: number, sessionLive: boolean, boundNow: boolean): boolean {
  return sessionLive && !boundNow && now - away.droppedAt <= SCREEN_REJOIN_MS;
}

/**
 * The frozen session this device may go on with as it starts (LIVE-R50): the one it last owned (`lastOwned`, kept on
 * the device), while the server still has it and its owner is gone, and only when this window owns another
 * (`ownId`). Null otherwise.
 */
export function resumableSession(sessions: LiveSessionInfo[], lastOwned: string | null, ownId: string): (LiveSessionInfo & { presentationId: string }) | null {
  if (!lastOwned || lastOwned === ownId) return null;
  // A kiosk's session is the kiosk's to go on with, never a person's window's (LIVE-R53).
  return sessions.find((s): s is LiveSessionInfo & { presentationId: string } => s.id === lastOwned && !s.ownerOnline && !s.kiosk && s.presentationId !== null) ?? null;
}

/**
 * The sessions a window offers to take control of ("Visas just nu", spec 04 §2): those allowing remote control, not
 * its own, not frozen (LIVE-R50: its owner gone, nothing to control; Lars, 2026-12-15), and not a free kiosk, which has
 * nothing to take control of and waits for a phone at its QR code (LIVE-R53).
 */
export function controllableSessions(sessions: LiveSessionInfo[], ownId: string): LiveSessionInfo[] {
  return sessions.filter((s) => s.remote && s.ownerOnline && s.id !== ownId && s.presentationId !== null);
}

/**
 * Where a resumed session goes on (LIVE-R50): the slide it showed, its outputs, under its own id, so no output asks
 * "Ta över" (LIVE-R23). Its pointer is newer than the session's and than `rev`, the newest this device's windows have:
 * one of them may have changed slides the server never got and then stopped, which would stop it here too.
 */
export function resumedSession(s: LiveSessionInfo & { presentationId: string }, rev: number): { sessionId: string; pointer: LivePointer; outputs: string[] } {
  const { itemId, partIndex, black, overlayId } = s.pointer;
  return {
    sessionId: s.id,
    pointer: { presentationId: s.presentationId, itemId, partIndex, black, overlayId: overlayId ?? null, rev: Math.max(s.pointer.rev, rev) + 1 },
    outputs: s.outputs.map((o) => o.id),
  };
}
