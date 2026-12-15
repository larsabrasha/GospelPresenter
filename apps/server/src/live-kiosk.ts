import { SCREEN_IDLE_MS } from '@gp/core';
import type { LiveStore } from './live-tables.ts';

// A kiosk's session in the live hub (spec 04, LIVE-R53 to R58): the rows marked `kiosk`, owned by the kiosk's id.

/** Whether a kiosk may open `presentationId` (LIVE-R55): the organisation's, not deleted. */
export function presentationOpenable(store: LiveStore, presentationId: string): boolean {
  return store.query('SELECT 1 FROM presentations WHERE id = ? AND deleted_at IS NULL', [presentationId]).length > 0;
}

/** The kiosk's other sessions than `sessionId`: one from before a restart, which ends, since a kiosk owns one (LIVE-R53). */
export function otherKioskSessions(store: LiveStore, kioskId: string, sessionId: string): string[] {
  return (store.query('SELECT id FROM live_sessions WHERE kiosk = 1 AND owner_user_id = ? AND id != ?', [kioskId, sessionId]) as { id: string }[]).map((r) => r.id);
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

/** When the first presenting kiosk goes free (LIVE-R58), or `other` if that is sooner; null when neither is due. */
export function kioskIdleDue(store: LiveStore, other: number | null): number | null {
  const [first] = store.query('SELECT min(changed_at) AS at FROM live_sessions WHERE kiosk = 1 AND presentation_id IS NOT NULL') as { at: number | null }[];
  const kiosk = first?.at == null ? null : Number(first.at) + SCREEN_IDLE_MS;
  return kiosk === null ? other : other === null ? kiosk : Math.min(kiosk, other);
}
