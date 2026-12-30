import type { LiveOwnState, LiveServerMessage } from '@gp/core';
import { forgetAway, unheardRejoins } from './live-rejoin.ts';
import type { LiveStore } from './live-tables.ts';

// Which outputs an owner's report binds to its session (spec 04 LIVE-R23, LIVE-R24, LIVE-R43).

/** What binding needs of the hub. */
export interface BindContext {
  /** Whether a saved screen has a page open on it (LIVE-A21). */
  online(displayId: string): boolean;
  /** Whether a session is live here. */
  sessionLive(sessionId: string): boolean;
  /** Lets go of temporary screens (their TVs show a new code). */
  release(ids: string[]): void;
  /** Answers the owner whose report this is. */
  say(m: LiveServerMessage): void;
  now: number;
}

/**
 * Binds the outputs the owner asked for and unbinds the rest of its own
 * (LIVE-R23). An output another live session sends to is taken only when
 * the owner says so ("Ta över"); otherwise the owner hears `output-taken`.
 * Returns every output whose picture may have changed.
 */
export function bindOutputs(store: LiveStore, state: LiveOwnState, ctx: BindContext): Set<string> {
  const touched = new Set<string>();
  const displays = store.query('SELECT id, kind FROM displays') as { id: string; kind: string }[];
  const ownScreens = (store.query('SELECT id FROM live_screens WHERE session_id = ?', [state.sessionId]) as { id: string }[]).map((x) => x.id);
  // A saved screen only while its page is open (LIVE-A21); a temporary screen only for the session that paired it.
  const known = new Set([...displays.filter((d) => d.kind !== 'screen' || ctx.online(d.id)).map((d) => d.id), ...ownScreens]);
  const mine = (store.query('SELECT display_id FROM live_bindings WHERE session_id = ?', [state.sessionId]) as { display_id: string }[]).map((b) => b.display_id);
  for (const id of mine) touched.add(id);
  // A screen bound again after a break (LIVE-R24) stays until the owner has heard it; it is told again.
  const unheard = unheardRejoins(store, state.sessionId, state.outputs).filter((id) => mine.includes(id) && known.has(id));
  if (unheard.length) ctx.say({ type: 'rejoined', sessionId: state.sessionId, outputs: unheard });
  const dropped = mine.filter((d) => (!state.outputs.includes(d) && !unheard.includes(d)) || !known.has(d));
  for (const id of dropped) store.query('DELETE FROM live_bindings WHERE display_id = ?', [id]);
  // A temporary screen switched off (✕) is let go: its TV shows a new code.
  ctx.release(ownScreens.filter((id) => dropped.includes(id)));
  // A saved screen let go for idling stays off until the owner switches it off (LIVE-R43); then it may be switched on again.
  const idled = (store.query('SELECT display_id FROM live_released WHERE session_id = ?', [state.sessionId]) as { display_id: string }[]).map((r) => r.display_id);
  for (const id of idled) if (!state.outputs.includes(id)) store.query('DELETE FROM live_released WHERE display_id = ? AND session_id = ?', [id, state.sessionId]);
  const stillIdle = idled.filter((id) => state.outputs.includes(id));
  if (stillIdle.length) ctx.say({ type: 'released', sessionId: state.sessionId, outputs: stillIdle });
  let refused = false;
  for (const id of state.outputs) {
    if (!known.has(id) || mine.includes(id) || stillIdle.includes(id)) continue;
    const [other] = store.query('SELECT session_id FROM live_bindings WHERE display_id = ?', [id]) as { session_id: string }[];
    if (other && ctx.sessionLive(other.session_id) && !state.takeOver.includes(id)) {
      refused = true;
      continue;
    }
    store.query(
      'INSERT INTO live_bindings (display_id, session_id, active_at) VALUES (?, ?, ?) ON CONFLICT (display_id) DO UPDATE SET session_id = excluded.session_id, active_at = excluded.active_at',
      [id, state.sessionId, ctx.now],
    );
    // Taken by this session: a session it was away from no longer gets it back.
    forgetAway(store, { displayId: id });
    touched.add(id);
  }
  if (refused) ctx.say({ type: 'error', error: 'output-taken' });
  return touched;
}

/** The saved screens bound to a session, and which: as the server starts, those that showed something when it stopped (LIVE-R24). */
export function boundScreens(store: LiveStore) {
  return store.query(
    `SELECT b.display_id AS displayId, b.session_id AS sessionId FROM live_bindings b JOIN displays d ON d.id = b.display_id WHERE d.kind = 'screen'`,
  ) as { displayId: string; sessionId: string }[];
}

/** The screens, saved and temporary, whose session has not changed slide since `before` (LIVE-R43). */
export function idleScreenBindings(store: LiveStore, before: number) {
  return store.query(
    `SELECT b.display_id, b.session_id, (t.id IS NOT NULL) AS temporary FROM live_bindings b LEFT JOIN live_screens t ON t.id = b.display_id
     WHERE b.active_at <= ? AND (t.id IS NOT NULL OR b.display_id IN (SELECT id FROM displays WHERE kind = 'screen'))`,
    [before],
  ) as { display_id: string; session_id: string; temporary: number }[];
}

/** When the screen bound longest without a slide change last had one (LIVE-R43); null with none bound. */
export function firstScreenActive(store: LiveStore): number | null {
  const [first] = store.query(
    `SELECT min(active_at) AS at FROM live_bindings WHERE display_id IN (SELECT id FROM live_screens UNION SELECT id FROM displays WHERE kind = 'screen')`,
  ) as { at: number | null }[];
  return first?.at == null ? null : Number(first.at);
}
