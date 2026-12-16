import { useCallback, useEffect, useRef, useState } from 'react';
import { GUEST_LIMITS, kioskCodeCheck, kioskDigits, kioskLinkCode, NO_DIGIT_TRIES, renewKioskCodes, type ShownKioskCode } from '@gp/core';
import type { LiveChannel } from './live.ts';
import { chosenOutputs, setOutput } from './owner.ts';
import type { LiveLink } from './remote.ts';

// The kiosk's side of the live protocol (docs/kiosk.md; spec 04 §11, LIVE-R53 to R59): it owns one session while it
// runs (useLiveOwner reports it, free between presentations), shows a QR code while free, and takes from the server
// `open-command` (a phone chose a presentation), `free` (a phone ended it, or 4 hours on one slide) and `restart`.

/** How often a free kiosk looks whether its code is due for a new one (KIOSK_CODE_RENEW_MS). */
const RENEW_CHECK_MS = 5000;

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const newCode = () => ({ code: kioskLinkCode(random), digits: kioskDigits(random) });

/** Stops presenting: the kiosk goes free, and lets go of the outputs it had switched on (LIVE-R56, LIVE-R25). */
function goFree(live: LiveChannel) {
  live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
  for (const id of chosenOutputs()) setOutput(id, false);
}

/**
 * A kiosk's code as its session lists it (KIOSK_CODE_HASH): the first 16 bytes of its SHA-256, in hex. Null where the
 * page has no `crypto.subtle` (plain http on a LAN), where a phone then skips the check and the kiosk still makes it.
 */
export async function kioskCodeHash(code: string): Promise<string | null> {
  if (!crypto.subtle) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));
  return Array.from(digest.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The codes the QR code shows while the kiosk is free (LIVE-R54): the newest to show with its six digits (LIVE-R61),
 * all those still good for a phone's `open`, and the QR code's hashed and joined by commas for its session
 * (useLiveOwner); never the digits hashed, whose million hashes a member could try. The digits still good go to the
 * server alone, joined by commas (`allDigits`), for a guest who types them from the printed QR code (LIVE-R66). None
 * is made while presenting, when no QR code shows; the next one comes as the kiosk goes free.
 */
export function useKioskCodes(free: boolean): { code: string | null; digits: string | null; shown: () => readonly ShownKioskCode[]; hashes: string; allDigits: string } {
  const codes = useRef<readonly ShownKioskCode[]>([]);
  const [list, setList] = useState<readonly ShownKioskCode[]>([]);
  const [hashes, setHashes] = useState('');
  useEffect(() => {
    if (!free) return;
    const renew = () => {
      codes.current = renewKioskCodes(codes.current, Date.now(), newCode);
      setList(codes.current); // the same list when nothing changed, which renders nothing
    };
    renew();
    const timer = setInterval(renew, RENEW_CHECK_MS);
    return () => clearInterval(timer);
  }, [free]);
  useEffect(() => {
    let gone = false;
    void Promise.all(list.map((c) => kioskCodeHash(c.code))).then((h) => !gone && setHashes(h.filter((x) => x !== null).join(',')));
    return () => {
      gone = true;
    };
  }, [list]);
  const shown = useCallback(() => codes.current, []); // the same function each render, for useKioskCommands's effect
  const allDigits = free ? list.map((c) => c.digits).join(',') : '';
  return { code: free ? (list[0]?.code ?? null) : null, digits: free ? (list[0]?.digits ?? null) : null, shown, hashes: free ? hashes : '', allDigits };
}

/**
 * Applies the server's commands to this kiosk's own live channel. A free kiosk opens a presentation only with a code
 * it showed in the last 10 minutes, or its six digits within their limit of tries (LIVE-R61); a presenting one from
 * any controller (LIVE-R55), the one it shows ended first, as the core presents one presentation at a time. It opens
 * on black (Lars, 2026-12-15), or on the slide a hand-over from Visning sends (`at`, LIVE-R62). The server has checked
 * that the presentation is the organisation's and not deleted; one not synced here yet shows once it arrives.
 */
export function useKioskCommands(live: LiveChannel, link: LiveLink, sessionId: string, shown: () => readonly ShownKioskCode[], restart: () => void) {
  const tries = useRef(NO_DIGIT_TRIES);
  useEffect(
    () =>
      link.onKiosk((m) => {
        if (m.type === 'restart') return restart();
        if (m.sessionId !== sessionId || m.type === 'take-digits') return;
        const presenting = live.pointer.presentationId;
        if (m.type === 'free') return presenting ? goFree(live) : undefined;
        if (!presenting) {
          const checked = kioskCodeCheck(shown(), tries.current, m.code, Date.now());
          tries.current = checked.tries;
          if (!checked.ok) return;
        }
        if (presenting === m.presentationId) return;
        if (presenting) goFree(live);
        live.set(m.at ? { presentationId: m.presentationId, ...m.at } : { presentationId: m.presentationId, itemId: null, partIndex: 0, black: true });
      }),
    [live, link, sessionId, shown, restart],
  );
}

/**
 * The digits a presenting kiosk shows in a corner for a guest to take over (LIVE-R66): the server's, until it hides
 * them, they are used, or GUEST_LIMITS.digitsMs has passed; null while there are none.
 */
export function useTakeDigits(link: LiveLink, sessionId: string): string | null {
  const [digits, setDigits] = useState<string | null>(null);
  useEffect(() => link.onKiosk((m) => m.type === 'take-digits' && m.sessionId === sessionId && setDigits(m.digits)), [link, sessionId]);
  useEffect(() => {
    if (!digits) return;
    const timer = setTimeout(() => setDigits(null), GUEST_LIMITS.digitsMs);
    return () => clearTimeout(timer);
  }, [digits]);
  return digits;
}
