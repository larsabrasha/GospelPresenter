// A kiosk installs a newer version of the desktop app itself (docs/kiosk.md, "The machine"): no one quits it, and
// under cage it ends only by a crash or Starta om, which installs nothing. Once a version is downloaded and the kiosk
// has stood free for a minute (no phone in the middle of choosing), the app quits into it; the image's loop starts
// the new version (apps/desktop/src/updates.ts, `runAfter`).
import { useEffect } from 'react';
import { useDesktopUpdate } from '../appUpdate.ts';

/** How long a kiosk stands free, a version downloaded, before it installs it; asked again as long if refused. */
const FREE_BEFORE_INSTALL_MS = 60_000;

/** `waitMs` only for the e2e tests (GP_TEST_KIOSK_UPDATE_MS in a development build, through the desktop app). */
export function useKioskUpdate(free: boolean, waitMs = window.gpDesktop?.kioskUpdateWaitMs ?? FREE_BEFORE_INSTALL_MS) {
  const ready = useDesktopUpdate()?.kind === 'ready';
  useEffect(() => {
    if (!free || !ready) return;
    // The desktop app refuses while an output is open: asked again after the same wait, while free, until it takes it.
    const timer = setInterval(() => void window.gpDesktop?.installUpdate?.(), waitMs);
    return () => clearInterval(timer);
  }, [free, ready, waitMs]);
}
