import type { Role } from '@gp/core';

/** One window's live socket, whichever runtime holds it. */
export interface LiveSocket {
  /** Stable for the connection, whichever object stands for it. */
  readonly id: string;
  readonly userId: string;
  readonly role: Role;
  /** The sessions this socket reported as their owner. */
  owns: string[];
  /** A guest's: the hash of its token, which its kiosk's session must still hold (live-guest.ts). */
  readonly tokenHash?: string | null;
  send(message: string): void;
}
