// The ways into an account as lists show them: one's own sign-ins under Inloggade enheter (D23), and everyone's for a
// Superadmin (Lars, 2026-12-12).

/**
 * A device signed in as the user, as Inloggade enheter under Mina inställningar lists it (D23): one sign-in, with the
 * sessions it made in each organisation the device switched to.
 */
export interface OwnSession {
  /** One of its sessions: ending it ends them all. */
  id: string;
  /** The name the device gave as it signed in ("iPhone", "Macintosh", a desktop app's computer). */
  deviceName: string;
  /** The organisations its sessions act in, the latest used first. */
  orgNames: string[];
  /** When the sign-in happened. */
  createdAt: number;
  lastUsedAt: number;
  /** The sign-in of the device asking. */
  current: boolean;
}

/**
 * A way into someone's account as a Superadmin sees it (Lars, 2026-12-12): a device's sign-in, as Inloggade enheter
 * lists it, a device paired at a desktop host, or an assistant's MCP key.
 */
export interface AdminSession {
  /** A session of the sign-in (ending it ends them all), or the key's id. */
  id: string;
  kind: 'device' | 'paired' | 'assistant';
  userId: string;
  userName: string;
  /** The device's name, or the key's. */
  deviceName: string;
  orgNames: string[];
  createdAt: number;
  /** Null for a key never used. */
  lastUsedAt: number | null;
  /** Used within `ACCOUNT_LIMITS.activeMs`. */
  active: boolean;
  /** The Superadmin's own sign-in, which is not ended from here. */
  current: boolean;
}

/** `GET /api/admin/sessions`: every way in, or one user's, or one organisation's members'; the active first. */
export interface AdminSessions {
  sessions: AdminSession[];
}

/** `GET /api/auth/sessions`. */
export interface OwnSessions {
  sessions: OwnSession[];
  /** Whether the device asking may sign another out: not a device paired at a desktop host. */
  mayEnd: boolean;
}
