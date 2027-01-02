import { outputWindow } from './outputWindow.ts';
import type { LiveControl } from './remote.ts';
import { forgetOwned } from './sessionIds.ts';

/**
 * Ends what this window presents. The output window closes with the presentation (Live.razor, Lars 2026-10-29); the
 * page stays, editing.
 */
export function endPresentation(live: LiveControl) {
  live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
  outputWindow().turn(false);
}

/** The same in a window that is signed out, which has only what it would go on with once signed in again (LiveChannel). */
export function forgetPresentation() {
  try {
    for (const key of Object.keys(sessionStorage).filter((k) => k.startsWith('gp.live:'))) sessionStorage.removeItem(key);
  } catch {
    // no storage: nothing kept
  }
  forgetOwned();
}
