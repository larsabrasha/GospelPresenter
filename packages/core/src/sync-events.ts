// What a shell tells the sync driver (sync-driver.ts) has happened, and the reading of it: the events come from the shell
// as plain JSON, so each is checked here before the driver acts on it.
import { MutationError } from './mutation.ts';
import { isObj } from './views/serde.ts';

/** Which halves a run does: a sync does both; a test may push or pull alone. */
export interface Parts {
  push: boolean;
  pull: boolean;
}

export type Event =
  /** `now` when a person asked for it. */
  | { type: 'sync'; parts: Parts; media: boolean; now: boolean }
  /** How many of the queue, from its front, the shell's uploads saw and let go (Lars, 2026-11-20); `held` when they kept the rest back for a later try. */
  | { type: 'pushLimit'; limit: number; held: boolean }
  | { type: 'nothingToPush' }
  | { type: 'answer'; status: number; body: unknown }
  | { type: 'failed'; error: string }
  | { type: 'rebased' }
  | { type: 'start' }
  | { type: 'close' }
  | { type: 'socketOpened' }
  | { type: 'poke' }
  | { type: 'socketClosed' }
  | { type: 'timer'; name: string };

export const bool = (o: Record<string, unknown>, k: string, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
export const int = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
export const partsOf = (v: unknown): Parts | null => (isObj(v) ? { push: bool(v, 'push', true), pull: bool(v, 'pull', true) } : null);

export function eventOf(o: unknown): Event {
  const invalid = () => new MutationError('invalid-args', 'event');
  if (!isObj(o)) throw invalid();
  switch (o.type) {
    case 'sync':
      return { type: 'sync', parts: partsOf(o)!, media: bool(o, 'media', false), now: bool(o, 'now', false) };
    case 'pushLimit': {
      const limit = int(o.limit);
      if (limit === undefined || limit < 0) throw invalid();
      return { type: 'pushLimit', limit, held: bool(o, 'held', false) };
    }
    case 'answer': {
      // The body as JSON, or (a native shell) its text, null when it is not JSON.
      let body: unknown = o.body ?? null;
      if (typeof o.text === 'string') {
        try {
          body = JSON.parse(o.text);
        } catch {
          body = null;
        }
      }
      const status = int(o.status);
      if (status === undefined) throw invalid();
      return { type: 'answer', status, body };
    }
    case 'failed':
      return { type: 'failed', error: typeof o.error === 'string' ? o.error : 'failed' };
    case 'rebased':
    case 'start':
    case 'close':
    case 'socketOpened':
    case 'poke':
    case 'socketClosed':
      return { type: o.type };
    case 'timer':
      return { type: 'timer', name: typeof o.name === 'string' ? o.name : '' };
    default:
      throw invalid();
  }
}
