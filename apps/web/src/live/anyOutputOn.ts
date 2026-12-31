import type { LiveSessionInfo } from '@gp/core';

/**
 * Whether the picture shown has an output to show on (issue 74, LIVE-R74): one of this computer's own, a screen or a
 * public output switched on, or a temporary screen. One without contact counts, as its row says Offline itself; one
 * that another presentation sends to does not. A kiosk is none: it presents by itself what it is handed. An output of
 * another window that shows the same presentation counts: a second tab drives the same picture.
 */
export function anyOutputOn({
  windowOpen,
  own,
  rows,
  temporary,
  elsewhereToo,
}: {
  /** An output window answers on this machine, whatever the switches know (`Playback.outputWindows`). */
  windowOpen: boolean;
  own: readonly { on: boolean }[];
  rows: readonly { chosen: boolean; elsewhere: string | null }[];
  temporary: readonly unknown[];
  elsewhereToo: boolean;
}): boolean {
  return windowOpen || own.some((x) => x.on) || rows.some((r) => r.chosen && r.elsewhere === null) || temporary.length > 0 || elsewhereToo;
}

/**
 * Whether another window shows this window's presentation on an output of its own, as a tab beside this one does. One
 * that is gone does not count: its screen stands still on what it showed last.
 */
export function shownElsewhereToo(sessions: readonly (Pick<LiveSessionInfo, 'id' | 'presentationId' | 'ownerOnline'> & { outputs: readonly unknown[] })[], sessionId: string): boolean {
  const presented = sessions.find((s) => s.id === sessionId)?.presentationId;
  return !!presented && sessions.some((s) => s.id !== sessionId && s.presentationId === presented && s.ownerOnline && s.outputs.length > 0);
}
