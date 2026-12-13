// A newer version of the desktop app (apps/desktop/src/updates.ts), shown in the bar: Starta om för att uppdatera
// restarts into one that is downloaded, Ny version links to one to download by hand. Hidden, not disabled, while this
// window presents, and asked again at the click (spec 06 DESK-R13, DESK-A1, DESK-A2).
import { useEffect, useState } from 'react';

export type AppUpdate = { kind: 'ready' | 'available'; version: string; url: string };

let busy: () => boolean = () => true;
let onBusy: (fn: () => void) => () => void = () => () => undefined;
let settled: () => Promise<boolean> = async () => false;

/**
 * `isBusy`: live from this window; `subscribe`: told when that may have changed; `isSettled`: what the page wrote is
 * safe across a restart. Once per window.
 */
export function installAppUpdate(isBusy: () => boolean, subscribe: (fn: () => void) => () => void, isSettled: () => Promise<boolean>): void {
  busy = isBusy;
  onBusy = subscribe;
  settled = isSettled;
}

/** The newer version to show now; null with none, in a browser, or while presenting. */
export function useAppUpdate(): AppUpdate | null {
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [presenting, setPresenting] = useState(busy);
  useEffect(() => {
    const desktop = window.gpDesktop;
    if (!desktop?.update || !desktop.onUpdate) return;
    let gone = false;
    void desktop.update().then((u) => !gone && u && setUpdate(u));
    const offUpdate = desktop.onUpdate(setUpdate);
    const offBusy = onBusy(() => setPresenting(busy()));
    return () => {
      gone = true;
      offUpdate();
      offBusy();
    };
  }, []);
  return update && !presenting ? update : null;
}

/** Restarts into the downloaded version once the page's writes are saved; false if something holds it back. */
export async function restartToUpdate(): Promise<boolean> {
  if (busy() || !(await settled()) || busy()) return false;
  return (await window.gpDesktop?.installUpdate?.()) ?? false;
}
