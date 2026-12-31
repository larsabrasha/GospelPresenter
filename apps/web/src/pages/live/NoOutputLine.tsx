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
 * starts, one switched for another and those Avsluta closes never make the line blink.
 */
const SETTLED_MS = 1500;

/**
 * "Ingen utgång är på" under the live picture, in the orange of an output without contact (issue 74, LIVE-R74): only
 * in the window that presents, as a controller does not know that computer's own outputs. It lies in the room under
 * its container, so nothing under a finger moves as it comes and goes. The status is there before its text, so a
 * screen reader says it once each time it comes.
 */
export function NoOutputLine({ link, owner, className }: { link: LiveLink; owner: { sessionId: string; outputWindows: OutputWindowsOpen }; className: string }) {
  const outputs = useOutputs(link, owner.sessionId);
  const windowOpen = useSyncExternalStore(owner.outputWindows.subscribe, owner.outputWindows.anyOpen);
  const none = useHeldFor(!anyOutputOn({ ...outputs, windowOpen }), SETTLED_MS);
  return (
    <p role="status" className={`absolute inset-x-0 top-full truncate text-[13px]/5 ${WARNING_TEXT} ${className}`}>
      {none && t('live.noOutputOn')}
    </p>
  );
}
