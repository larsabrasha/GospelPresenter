import { SCREEN_IDLE_MS, type LiveServerMessage } from '@gp/core';
import type { LiveSocket } from './live-socket.ts';
import { relay } from './live-relay.ts';
import type { LiveStore } from './live-tables.ts';

// A kiosk's session in the live hub (spec 04, LIVE-R53 to R58): the rows marked `kiosk`, owned by the kiosk's id.

/** Sends Starta om (LIVE-R59) to the kiosk's own sockets among `sockets`; true when it had one. */
export function restartSockets(sockets: LiveSocket[], kioskId: string): boolean {
  const theirs = sockets.filter((o) => o.role === 'kiosk' && o.userId === kioskId);
  relay(theirs, JSON.stringify({ type: 'restart' } satisfies LiveServerMessage));
  return theirs.length > 0;
}

/** Whether a kiosk may open `presentationId` (LIVE-R55): the organisation's, not deleted. */
export function presentationOpenable(store: LiveStore, presentationId: string): boolean {
  return store.query('SELECT 1 FROM presentations WHERE id = ? AND deleted_at IS NULL', [presentationId]).length > 0;
}

/** The kiosk's other sessions than `sessionId`: one from before a restart, which ends, since a kiosk owns one (LIVE-R53). */
export function otherKioskSessions(store: LiveStore, kioskId: string, sessionId: string): string[] {
  return (store.query('SELECT id FROM live_sessions WHERE kiosk = 1 AND owner_user_id = ? AND id != ?', [kioskId, sessionId]) as { id: string }[]).map((r) => r.id);
}

/** Whether the kiosk owns a session online other than `ids`: those, their socket closed, were replaced by a restart. */
export function kioskReplaced(store: LiveStore, kioskId: string, ids: string[], online: Set<string>): boolean {
  return (store.query('SELECT id FROM live_sessions WHERE kiosk = 1 AND owner_user_id = ?', [kioskId]) as { id: string }[]).some((r) => !ids.includes(r.id) && online.has(r.id));
}

/**
 * The presenting kiosks, their owner online, whose slide has not changed for SCREEN_IDLE_MS (LIVE-R58): each is told
 * to go free, and its time moves on, so it is told again only after as long, should it not go free.
 */
export function idleKiosks(store: LiveStore, now: number, online: Set<string>): string[] {
  const idle = (
    store.query('SELECT id FROM live_sessions WHERE kiosk = 1 AND presentation_id IS NOT NULL AND changed_at <= ?', [now - SCREEN_IDLE_MS]) as { id: string }[]
  )
    .map((r) => r.id)
    .filter((id) => online.has(id));
  for (const id of idle) store.query('UPDATE live_sessions SET changed_at = ? WHERE id = ?', [now, id]);
  return idle;
}

/**
 * When the first presenting kiosk online goes free (LIVE-R58), or `other` if that is sooner; null when neither is due.
 * One offline is left out, as `idleKiosks` leaves it: else its moment, past and never moved, would be due at once
 * again and again. Back online, its report schedules the check anew.
 */
export function kioskIdleDue(store: LiveStore, other: number | null, online: Set<string>): number | null {
  const rows = store.query('SELECT id, changed_at FROM live_sessions WHERE kiosk = 1 AND presentation_id IS NOT NULL') as { id: string; changed_at: number }[];
  const times = rows.filter((r) => online.has(r.id)).map((r) => Number(r.changed_at));
  const kiosk = times.length ? Math.min(...times) + SCREEN_IDLE_MS : null;
  return kiosk === null ? other : other === null ? kiosk : Math.min(kiosk, other);
}
