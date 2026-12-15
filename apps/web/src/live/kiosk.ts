import { useCallback, useEffect, useRef, useState } from 'react';
import { kioskCodeAccepted, kioskLinkCode, renewKioskCodes, type ShownKioskCode } from '@gp/core';
import type { LiveChannel } from './live.ts';
import { chosenOutputs, setOutput } from './owner.ts';
import type { LiveLink } from './remote.ts';

// The kiosk's side of the live protocol (docs/kiosk.md; spec 04 §11, LIVE-R53 to R59): it owns one session while it
// runs (useLiveOwner reports it, free between presentations), shows a QR code while free, and takes from the server
// `open-command` (a phone chose a presentation), `free` (a phone ended it, or 4 hours on one slide) and `restart`.

/** How often a free kiosk looks whether its code is due for a new one (KIOSK_CODE_RENEW_MS). */
const RENEW_CHECK_MS = 5000;

const newCode = () => kioskLinkCode((n) => crypto.getRandomValues(new Uint8Array(n)));

/** Stops presenting: the kiosk goes free, and lets go of the outputs it had switched on (LIVE-R56, LIVE-R25). */
function goFree(live: LiveChannel) {
  live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
  for (const id of chosenOutputs()) setOutput(id, false);
}

/**
 * The codes the QR code shows while the kiosk is free (LIVE-R54): the newest to show, and all those still good for a
 * phone's `open`. None is made while presenting, when no QR code shows; the next one comes as the kiosk goes free.
 */
export function useKioskCodes(free: boolean): { code: string | null; shown: () => readonly ShownKioskCode[] } {
  const codes = useRef<readonly ShownKioskCode[]>([]);
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!free) return;
    const renew = () => {
      codes.current = renewKioskCodes(codes.current, Date.now(), newCode);
      setCode(codes.current[0]!.code);
    };
    renew();
    const timer = setInterval(renew, RENEW_CHECK_MS);
    return () => clearInterval(timer);
  }, [free]);
  const shown = useCallback(() => codes.current, []); // the same function each render, for useKioskCommands's effect
  return { code: free ? code : null, shown };
}

/**
 * Applies the server's commands to this kiosk's own live channel. A free kiosk opens a presentation only with a code
 * it showed in the last 10 minutes; a presenting one from any controller (LIVE-R55), the one it shows ended first, as
 * the core presents one presentation at a time. It opens on black (Lars, 2026-12-15). The server has checked that the
 * presentation is the organisation's and not deleted; one not synced here yet shows once it arrives.
 */
export function useKioskCommands(live: LiveChannel, link: LiveLink, sessionId: string, shown: () => readonly ShownKioskCode[], restart: () => void) {
  useEffect(
    () =>
      link.onKiosk((m) => {
        if (m.type === 'restart') return restart();
        if (m.sessionId !== sessionId) return;
        const presenting = live.pointer.presentationId;
        if (m.type === 'free') return presenting ? goFree(live) : undefined;
        if (!presenting && !kioskCodeAccepted(shown(), m.code, Date.now())) return;
        if (presenting === m.presentationId) return;
        if (presenting) goFree(live);
        live.set({ presentationId: m.presentationId, itemId: null, partIndex: 0, black: true });
      }),
    [live, link, sessionId, shown, restart],
  );
}
