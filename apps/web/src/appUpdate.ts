// A newer version of the desktop app (apps/desktop/src/updates.ts), shown in the bar: Starta om för att uppdatera
// restarts into one that is downloaded, Ny version links to one to download by hand. Hidden, not disabled, while
// anything is presented from here, or on the host from any device; asked again at the click, which also waits as a
// reload does (newBuild.ts `mayLeave`: no hold, the writes saved) (spec 06 DESK-R13, DESK-A1, DESK-A2).
import { useEffect, useReducer, useState } from 'react';
import { mayLeave } from './newBuild.ts';

export type AppUpdate = { kind: 'ready' | 'available'; version: string; url: string };

let busy: () => boolean = () => true;
let onBusy: (fn: () => void) => () => void = () => () => undefined;

/** `isBusy`: a restart would cut something live; `subscribe`: told when that may have changed. Once per window. */
export function installAppUpdate(isBusy: () => boolean, subscribe: (fn: () => void) => () => void): void {
  busy = isBusy;
  onBusy = subscribe;
}

/** The newer version the desktop app knows of, whatever the page does; null with none, or in a browser. */
export function useDesktopUpdate(): AppUpdate | null {
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  useEffect(() => {
    const desktop = window.gpDesktop;
    if (!desktop?.update || !desktop.onUpdate) return;
    let gone = false;
    void desktop.update().then((u) => !gone && u && setUpdate(u));
    const off = desktop.onUpdate(setUpdate);
    return () => {
      gone = true;
      off();
    };
  }, []);
  return update;
}

/** The newer version to show now; null with none, in a browser, or while presenting. */
export function useAppUpdate(): AppUpdate | null {
  const update = useDesktopUpdate();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Read as it is drawn, and followed only once there is a version to show: every slide change tells, and there
  // almost never is one.
  const shown = update !== null;
  useEffect(() => (shown ? onBusy(redraw) : undefined), [shown]);
  return update && !busy() ? update : null;
}

/** Restarts into the downloaded version once nothing holds the page; false if something does. */
export async function restartToUpdate(): Promise<boolean> {
  if (busy() || !(await mayLeave()) || busy()) return false;
  return (await window.gpDesktop?.installUpdate?.()) ?? false;
}
