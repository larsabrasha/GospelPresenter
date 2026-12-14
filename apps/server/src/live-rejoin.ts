import { mayRejoin } from '@gp/core';
import type { LiveStore } from './live-tables.ts';

// Saved screens that come back after a break (spec 04 LIVE-R24; Lars, 2026-12-14): one switched off for being away
// longer than SCREEN_GRACE_MS is bound to its session again when it is back within SCREEN_REJOIN_MS, while that
// session goes on and no other has taken it. `live_away` remembers where it was, and under which code; `live_rejoined`
// marks a screen bound again until its owner reports it among its outputs, so a report sent before the owner heard
// does not drop it: for at most REJOIN_UNHEARD_REPORTS reports, as an owner too old to know `rejoined` never lists it.

/** How many reports without a screen bound again keep it bound: those sent before the owner heard, with room to spare. */
const REJOIN_UNHEARD_REPORTS = 2;

/** A saved screen stayed away SCREEN_GRACE_MS: remembers the session it was bound to, then lets it go. */
export function screenAway(store: LiveStore, displayId: string, droppedAt: number): void {
  const [b] = store.query('SELECT session_id FROM live_bindings WHERE display_id = ?', [displayId]) as { session_id: string }[];
  store.query('DELETE FROM live_rejoined WHERE display_id = ?', [displayId]);
  const [d] = store.query('SELECT code FROM displays WHERE id = ?', [displayId]) as { code: string }[];
  if (b && d) {
    store.query(
      'INSERT INTO live_away (display_id, session_id, code, dropped_at) VALUES (?, ?, ?, ?) ON CONFLICT (display_id) DO UPDATE SET session_id = excluded.session_id, code = excluded.code, dropped_at = excluded.dropped_at',
      [displayId, b.session_id, d.code, droppedAt],
    );
  }
  store.query('DELETE FROM live_bindings WHERE display_id = ?', [displayId]);
}

/**
 * A saved screen is back: bound to the session it was away from again, if `mayRejoin` says so. The session it
 * rejoined, or null. Either way it is no longer away.
 */
export function rejoinScreen(store: LiveStore, displayId: string, now: number, sessionLive: (id: string) => boolean): string | null {
  const [away] = store.query('SELECT session_id, dropped_at FROM live_away WHERE display_id = ?', [displayId]) as { session_id: string; dropped_at: number }[];
  if (!away) return null;
  store.query('DELETE FROM live_away WHERE display_id = ?', [displayId]);
  const bound = store.query('SELECT 1 FROM live_bindings WHERE display_id = ?', [displayId]).length > 0;
  if (!mayRejoin({ sessionId: away.session_id, droppedAt: Number(away.dropped_at) }, now, sessionLive(away.session_id), bound)) return null;
  store.query('INSERT INTO live_bindings (display_id, session_id, active_at) VALUES (?, ?, ?)', [displayId, away.session_id, now]);
  store.query('INSERT INTO live_rejoined (display_id, session_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [displayId, away.session_id]);
  return away.session_id;
}

/**
 * The screens bound to `sessionId` again that its owner's report does not list yet: they stay bound, and the owner
 * is told again, up to REJOIN_UNHEARD_REPORTS reports; the next one lets them go as any report would. Those it
 * lists are its own once more, unmarked.
 */
export function unheardRejoins(store: LiveStore, sessionId: string, outputs: string[]): string[] {
  const marked = store.query('SELECT display_id, unheard FROM live_rejoined WHERE session_id = ?', [sessionId]) as { display_id: string; unheard: number }[];
  const kept: string[] = [];
  for (const { display_id: id, unheard } of marked) {
    if (outputs.includes(id) || Number(unheard) >= REJOIN_UNHEARD_REPORTS) store.query('DELETE FROM live_rejoined WHERE display_id = ? AND session_id = ?', [id, sessionId]);
    else {
      store.query('UPDATE live_rejoined SET unheard = unheard + 1 WHERE display_id = ? AND session_id = ?', [id, sessionId]);
      kept.push(id);
    }
  }
  return kept;
}

/** After an organisation's outputs changed: a screen deleted, or given a new code, comes back to no session (LIVE-R24). */
export function forgetStaleAway(store: LiveStore): void {
  store.query('DELETE FROM live_away WHERE display_id NOT IN (SELECT id FROM displays WHERE displays.code = live_away.code)');
  store.query('DELETE FROM live_rejoined WHERE display_id NOT IN (SELECT id FROM displays)');
}

/** Another session took a screen, or a session ended: nothing comes back to it. */
export function forgetAway(store: LiveStore, where: { displayId: string } | { sessionId: string }): void {
  const [column, value] = 'displayId' in where ? ['display_id', where.displayId] : ['session_id', where.sessionId];
  store.query(`DELETE FROM live_away WHERE ${column} = ?`, [value]);
  store.query(`DELETE FROM live_rejoined WHERE ${column} = ?`, [value]);
}
