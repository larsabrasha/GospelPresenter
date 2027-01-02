// Kiosks (spec 01 "Kiosk", AUTH-R20–R22, PERM-R11; docs/kiosk.md): a computer at a projector that presents for the
// organisation, a device of its own and no member. An Admin adds one by the code it shows; its token then acts with
// the role `kiosk`.
import { z } from 'zod';

export const KIOSK_LIMITS = {
  /** Kiosks per organisation (spec 01 "Kiosk"). */
  perOrg: 20,
  /** The most characters of a kiosk's name. */
  name: 200,
  /** How long a code to add a kiosk, and its QR token, are good for (AUTH-R20). */
  codeMs: 10 * 60_000,
} as const;

/** What a kiosk's token starts with, so a log or a scan for secrets tells one from a session's token. */
export const KIOSK_TOKEN_PREFIX = 'gpkt_';

/** The code a kiosk shows to be added: six digits (AUTH-R20). */
export const KIOSK_CODE = /^\d{6}$/;
/** A kiosk's own id while it waits to be added, and the QR token it shows: 32 random bytes, base64url. */
export const KIOSK_SECRET = /^[A-Za-z0-9_-]{43}$/;

/** A kiosk as Fasta utgångar lists it (AUTH-R22): never its token. */
export interface KioskRow {
  id: string;
  name: string;
  /** The name of the Admin who added it, as it is now; empty once they are gone. */
  createdBy: string;
  createdAt: number;
  lastUsedAt: number;
  /** One of the church's rooms (docs/planning.md, "Rooms"), for the guest mode (spec 04 LIVE-R64); null: members only. */
  roomId: string | null;
}

/**
 * `POST /api/kiosk/start`, the kiosk's own ask, every 2 s while not added: its code and QR token to show, or, once an
 * Admin claimed it, its token this once.
 */
export type KioskStart = { id: string; code: string; qr: string; expiresAt: number } | { id: string; token: string; name: string; orgName: string };

const kioskName = z.string().trim().min(1).max(KIOSK_LIMITS.name);

/** `POST /api/kiosks/claim`: an Admin adds the kiosk showing this code or QR token, by a name. */
/** `POST /api/kiosks/check`: whether six digits are a kiosk's, before it is named (spec 04 LIVE-R70). */
export const checkKioskRequest = z.object({ code: z.string().regex(KIOSK_CODE) });

export const claimKioskRequest = z.union([
  z.object({ code: z.string().regex(KIOSK_CODE), name: kioskName }),
  z.object({ qr: z.string().regex(KIOSK_SECRET), name: kioskName }),
]);

/** `PATCH /api/kiosks/{id}`: a new name. */
export const renameKioskRequest = z.object({ name: kioskName });

/** `PUT /api/kiosks/{id}/room`: the kiosk's room under Lokal (spec 04 LIVE-R64), or none. */
export const kioskRoomRequest = z.object({ roomId: z.string().min(1).max(100).nullable() });

/** `GET /api/kiosk/me`, the kiosk's own: who it is. */
export interface KioskMe {
  id: string;
  name: string;
  orgId: string;
  orgName: string;
  /** The new features that are on in its organisation now (features.ts). An older server sends none. */
  newFeatures?: readonly string[];
}
