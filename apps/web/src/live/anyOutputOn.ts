import type { Display, LiveSessionInfo } from '@gp/core';
import { t } from '../i18n.ts';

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

/** An output by name; a public one is no screen in the room. */
interface NamedOutput {
  name: string;
  isPublic: boolean;
}

/**
 * The outputs `anyOutputOn` counts, by name, for the button on a phone (issue 115, LIVE-R77): those that show the
 * picture, and those chosen that do not, being offline. An output window no switch knows of is another screen. Another
 * window's (`elsewhereToo`) are in neither: this one does not know which they are.
 */
export function outputsNow({
  windowOpen,
  own,
  rows,
  temporary,
}: {
  windowOpen: boolean;
  own: readonly { name: string; on: boolean }[];
  rows: readonly { display: Pick<Display, 'name' | 'kind'>; chosen: boolean; sending: boolean; offline: boolean; elsewhere: string | null }[];
  temporary: readonly { n: number }[];
}): { showing: NamedOutput[]; offline: NamedOutput[] } {
  const screen = (name: string) => ({ name, isPublic: false });
  const saved = (r: (typeof rows)[number]) => ({ name: r.display.name, isPublic: r.display.kind === 'public' });
  const ownOn = own.filter((x) => x.on).map((x) => screen(x.name));
  return {
    showing: [
      ...(windowOpen && !ownOn.length ? [screen(t('live.otherScreen'))] : ownOn),
      ...rows.filter((r) => r.sending).map(saved),
      ...temporary.map((x) => screen(t('screens.temporary', { n: x.n }))),
    ],
    offline: rows.filter((r) => r.chosen && r.offline && r.elsewhere === null).map(saved),
  };
}

/**
 * Whether another window shows this window's presentation on an output of its own, as a tab beside this one does. One
 * that is gone does not count: its screen stands still on what it showed last.
 */
export function shownElsewhereToo(sessions: readonly (Pick<LiveSessionInfo, 'id' | 'presentationId' | 'ownerOnline'> & { outputs: readonly unknown[] })[], sessionId: string): boolean {
  const presented = sessions.find((s) => s.id === sessionId)?.presentationId;
  return !!presented && sessions.some((s) => s.id !== sessionId && s.presentationId === presented && s.ownerOnline && s.outputs.length > 0);
}
