import { useSyncExternalStore } from 'react';
import { t } from '../../i18n.ts';
import { anyOutputOn } from '../../live/anyOutputOn.ts';
import type { OutputWindowsOpen } from '../../live/playback.ts';
import type { LiveLink } from '../../live/remote.ts';
import { WARNING_TEXT } from '../../ui/Toggle.tsx';
import { useHeldFor } from '../../ui/useHeldFor.ts';
import { useOutputs } from './useOutputs.ts';

/**
 * How long every output has been off before it is said: the outputs that come on by themselves as a presentation
 * starts, one switched for another and those Avsluta closes never make it blink.
 */
const SETTLED_MS = 1500;

/** The window that presents: its session, and whether its output windows are open. */
export interface OutputsOwner {
  sessionId: string;
  outputWindows: OutputWindowsOpen;
}

/** This window's outputs, and whether none is on and that is to be said (LIVE-R74): by the line, and by a phone's button. */
export function useNoOutput(link: LiveLink, owner: OutputsOwner) {
  const outputs = { ...useOutputs(link, owner.sessionId), windowOpen: useSyncExternalStore(owner.outputWindows.subscribe, owner.outputWindows.anyOpen) };
  return { outputs, none: useHeldFor(!anyOutputOn(outputs), SETTLED_MS) };
}

/**
 * "Ingen utgång är på" under the live picture, in the orange of an output without contact (issue 74, LIVE-R74): only
 * in the window that presents, as a controller does not know that computer's own outputs. It lies in the room under
 * its container, so nothing under a finger moves as it comes and goes. The status is there before its text, so a
 * screen reader says it once each time it comes. On a phone the button under Släck says it to the eye (DisplayButton),
 * and the line is a screen reader's alone (`unseen`).
 */
export function NoOutputLine({ link, owner, unseen }: { link: LiveLink; owner: OutputsOwner; unseen?: boolean }) {
  const { none } = useNoOutput(link, owner);
  return (
    <p role="status" className={unseen ? 'sr-only' : `absolute inset-x-0 top-full mt-0.5 truncate text-center text-[13px]/5 ${WARNING_TEXT}`}>
      {none && t('live.noOutputOn')}
    </p>
  );
}
