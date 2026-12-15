// A kiosk installs a newer version of the desktop app itself (docs/kiosk.md, "The machine"): no one quits it, and
// under cage it ends only by a crash or Starta om, which installs nothing. Once a version is downloaded and the kiosk
// has stood free for a minute (no phone in the middle of choosing), the app quits into it; the image's loop starts
// the new version (apps/desktop/src/updates.ts, `runAfter`).
import { useEffect } from 'react';
import { useDesktopUpdate } from '../appUpdate.ts';

/** How long a kiosk stands free, a version downloaded, before it installs it. */
const FREE_BEFORE_INSTALL_MS = 60_000;

export function useKioskUpdate(free: boolean) {
  const ready = useDesktopUpdate()?.kind === 'ready';
  useEffect(() => {
    if (!free || !ready) return;
    const timer = setTimeout(() => void window.gpDesktop?.installUpdate?.(), FREE_BEFORE_INSTALL_MS);
    return () => clearTimeout(timer);
  }, [free, ready]);
}
