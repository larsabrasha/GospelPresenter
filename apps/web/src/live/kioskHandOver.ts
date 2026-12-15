import { useEffect, useState } from 'react';
import type { LiveSessionInfo } from '@gp/core';
import { navigate } from '../ui/router.ts';
import { outputWindow } from './outputWindow.ts';
import { chosenOutputs, setOutput } from './owner.ts';
import { useLiveSessions, type LiveControl, type LiveLink } from './remote.ts';

// Handing over to a kiosk from Visning (spec 04 LIVE-R62, docs/kiosk.md "The phone"): the window presenting sends
// `open` with the six digits the free kiosk shows and the slide it stands on; once the kiosk shows the presentation,
// the window stops presenting, lets its outputs go and drives the kiosk from the controller's live page.

/** How long the window waits for the kiosk to show what it was handed: as the kiosk's page waits after a scan. */
const HAND_OVER_WAIT_MS = 5000;

/** The organisation's kiosks, one session each (the one online after a restart), none under the policy Aldrig (LIVE-R57). */
function kioskOutputs(sessions: LiveSessionInfo[]): LiveSessionInfo[] {
  const byKiosk = new Map<string, LiveSessionInfo>();
  for (const s of sessions) {
    if (!s.kiosk || !s.remote) continue;
    const known = byKiosk.get(s.kiosk);
    if (!known || (s.ownerOnline && !known.ownerOnline)) byKiosk.set(s.kiosk, s);
  }
  return [...byKiosk.values()].toSorted((a, b) => a.deviceName.localeCompare(b.deviceName));
}

/**
 * The kiosks to hand over to, and `handOver`, which sends this window's presentation and slide to one with its
 * digits. `waiting` is the kiosk's session id while it has not shown it yet; `failed` once it did not within
 * HAND_OVER_WAIT_MS: the digits wrong or too old, or the kiosk gone.
 */
export function useKioskHandOver(link: LiveLink, live: LiveControl) {
  const { sessions } = useLiveSessions(link);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const presentationId = live.pointer.presentationId;
  const shown = waiting ? sessions.find((s) => s.id === waiting)?.presentationId : undefined;
  useEffect(() => {
    if (!waiting || !presentationId) return;
    if (shown === presentationId) {
      // Taken over: this window lets go of the presentation and its outputs (LIVE-R25), then drives the kiosk.
      live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
      outputWindow().turn(false);
      for (const id of chosenOutputs()) setOutput(id, false);
      return navigate({ page: 'presentation', id: presentationId, remote: true, session: waiting });
    }
    const timer = setTimeout(() => {
      setWaiting(null);
      setFailed(true);
    }, HAND_OVER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, shown, presentationId, live]);
  const handOver = (kiosk: LiveSessionInfo, digits: string) => {
    const p = live.pointer;
    if (!p.presentationId) return;
    setFailed(false);
    setWaiting(kiosk.id);
    link.open(kiosk.id, p.presentationId, digits, { itemId: p.itemId, partIndex: p.partIndex, black: p.black, overlayId: p.overlayId });
  };
  return { kiosks: kioskOutputs(sessions), waiting, failed, handOver, clearFailed: () => setFailed(false) };
}
