import type { LiveOwnState, Role } from '@gp/core';

/** One window's live socket, whichever runtime holds it. */
export interface LiveSocket {
  /** Stable for the connection, whichever object stands for it. */
  readonly id: string;
  readonly userId: string;
  readonly role: Role;
  /** Its place in the order the organisation's open sockets were opened: higher, later (`nextOrder`). */
  readonly order: number;
  /** The sessions this socket reported as their owner. */
  owns: string[];
  /** A guest's: the hash of its token, which its kiosk's session must still hold (live-guest.ts). */
  readonly tokenHash?: string | null;
  send(message: string): void;
}

/** The `order` of a socket opened now, beside those open already; one let in before sockets had an order comes first. */
export const nextOrder = (open: { order?: number }[]) => 1 + Math.max(0, ...open.map((s) => s.order ?? 0));

/**
 * Whether `report` on `s` is one the network held while its window went on on a newer socket (LIVE-R47, issue 181): that
 * one owns the session too, and the report's `rev` is behind the one `held`. Not `rev` alone, which begins again with a
 * reload, a kiosk that goes free and a session resumed; nor the newer socket alone, as two tabs may share a session.
 */
export function isLate(s: LiveSocket, report: LiveOwnState, held: string, sockets: LiveSocket[]): boolean {
  if (report.pointer.rev >= (JSON.parse(held) as LiveOwnState['pointer']).rev) return false;
  return sockets.some((o) => o.order > s.order && o.owns.includes(report.sessionId));
}
