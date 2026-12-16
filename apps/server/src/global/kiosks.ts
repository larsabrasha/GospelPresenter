// Kiosks (spec 01 "Kiosk", AUTH-R20–R22, PERM-R11; docs/kiosk.md): devices of an organisation, not users. A kiosk
// that has no token asks for a code to show, an Admin claims the code, and the kiosk's next ask collects its token.
import { KIOSK_CODE, KIOSK_LIMITS, KIOSK_SECRET, KIOSK_TOKEN_PREFIX, type KioskMe, type KioskRow, type KioskStart } from '@gp/core';
import { newDigits, newRowId, newSecret, sha256 } from '../crypto.ts';
import type { GlobalSql, Row } from './sql.ts';

/** A code that was claimed but never collected, or one that ran out, goes after a day, with a kiosk never handed its token. */
const STALE_MS = 24 * 60 * 60_000;

/** Who a kiosk's token acts as: the kiosk, in its organisation (PERM-R11). */
export interface KioskCaller {
  kioskId: string;
  orgId: string;
  name: string;
  createdAt: number;
}

const kioskRow = (r: Row): KioskRow => ({
  id: String(r.id),
  name: String(r.name),
  createdBy: String(r.created_by_name ?? ''),
  createdAt: Number(r.created_at),
  lastUsedAt: Number(r.last_used_at),
  roomId: r.room_id == null ? null : String(r.room_id),
});

/** A kiosk as a guest's routes know it (live-guest.ts): its id, name and room (LIVE-R64). */
export interface GuestKioskRef {
  id: string;
  name: string;
  roomId: string | null;
}

export class KioskService {
  constructor(
    private sql: GlobalSql,
    private now: () => number,
  ) {}

  /**
   * The kiosk's ask (AUTH-R20): with the id it kept, its token once claimed (this once), or its code while that is
   * good; else a new code under a new id or the one it kept. `issued` when a code was handed out, which the caller
   * counts against the address; 'no-free-code' when none was found.
   */
  async start(id: string | null): Promise<{ start: KioskStart; issued: boolean } | 'no-free-code'> {
    const now = this.now();
    const kept = id && KIOSK_SECRET.test(id) ? id : null;
    const idHash = kept ? await sha256(kept) : null;
    const [known] = idHash ? await this.sql.all('SELECT code, qr, expires_at, kiosk_id FROM kiosk_codes WHERE id_hash = ?', [idHash]) : [];
    if (kept && idHash && known?.kiosk_id) {
      const collected = await this.collect(idHash, String(known.kiosk_id));
      if (collected) return { start: { id: kept, ...collected }, issued: false };
    } else if (kept && known && Number(known.expires_at) > now) {
      return { start: { id: kept, code: String(known.code), qr: String(known.qr), expiresAt: Number(known.expires_at) }, issued: false };
    }
    // Only when a code is handed out, not on every ask: what a day has left behind goes.
    await this.sql.batch([
      ['DELETE FROM kiosks WHERE token_hash IS NULL AND created_at < ?', [now - STALE_MS]],
      ['DELETE FROM kiosk_codes WHERE created_at < ?', [now - STALE_MS]],
    ]);
    const kioskId = kept ?? newSecret('');
    const hash = idHash ?? (await sha256(kioskId));
    const expiresAt = now + KIOSK_LIMITS.codeMs;
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = newDigits(6);
      // Nor one a TV at /display shows: Lägg till enhet takes either by its six digits (spec 04 LIVE-R70).
      if ((await this.sql.all('SELECT 1 FROM screens WHERE pin = ? AND pin_expires > ?', [code, now])).length) continue;
      const qr = newSecret('');
      // An expired code still in a row gives way; a code another kiosk took meanwhile makes the batch fail on the
      // unique code, and another is tried.
      try {
        await this.sql.batch([
          ['DELETE FROM kiosk_codes WHERE code = ? AND expires_at <= ? AND kiosk_id IS NULL', [code, now]],
          [
            `INSERT INTO kiosk_codes (id_hash, code, qr, expires_at, created_at, kiosk_id) VALUES (?, ?, ?, ?, ?, NULL)
             ON CONFLICT (id_hash) DO UPDATE SET code = excluded.code, qr = excluded.qr, expires_at = excluded.expires_at, kiosk_id = NULL`,
            [hash, code, qr, expiresAt, now],
          ],
        ]);
      } catch {
        continue;
      }
      return { start: { id: kioskId, code, qr, expiresAt }, issued: true };
    }
    return 'no-free-code';
  }

  /** Hands a claimed kiosk its token, once: of two asks at once, one sets it. Null when it was handed already. */
  private async collect(idHash: string, kioskId: string): Promise<{ token: string; name: string; orgName: string } | null> {
    const token = newSecret(KIOSK_TOKEN_PREFIX);
    const now = this.now();
    const [set] = await this.sql.batch([
      ['UPDATE kiosks SET token_hash = ?, last_used_at = ? WHERE id = ? AND token_hash IS NULL', [await sha256(token), now, kioskId]],
      ['DELETE FROM kiosk_codes WHERE id_hash = ?', [idHash]],
    ]);
    if (set !== 1) return null;
    const [k] = await this.sql.all('SELECT k.name, o.name AS org_name FROM kiosks k JOIN orgs o ON o.id = k.org_id WHERE k.id = ?', [kioskId]);
    return { token, name: String(k?.name ?? ''), orgName: String(k?.org_name ?? '') };
  }

  /**
   * An Admin adds the kiosk showing `code` or `qr` to `orgId` as `name` (AUTH-R20): single use, while good, at most
   * KIOSK_LIMITS.perOrg kiosks. 'invalid' for a code no kiosk shows now; 'limit' when the organisation has its share.
   */
  /**
   * Whether six digits are a kiosk's that waits to be added, and whether the organisation has room for it, without
   * claiming it: Lägg till enhet asks before the name (spec 04 LIVE-R70), and the claim checks both again.
   */
  async check(code: string, orgId: string): Promise<'ok' | 'invalid' | 'limit'> {
    if (!KIOSK_CODE.test(code)) return 'invalid';
    const [c] = await this.sql.all('SELECT 1 FROM kiosk_codes WHERE code = ? AND expires_at > ? AND kiosk_id IS NULL', [code, this.now()]);
    if (!c) return 'invalid';
    const [n] = await this.sql.all('SELECT count(*) AS n FROM kiosks WHERE org_id = ?', [orgId]);
    return Number(n?.n ?? 0) < KIOSK_LIMITS.perOrg ? 'ok' : 'limit';
  }

  async claim(by: { code: string } | { qr: string }, orgId: string, userId: string, name: string): Promise<KioskRow | 'invalid' | 'limit'> {
    const now = this.now();
    const [column, value] = 'code' in by ? ['code', by.code] : ['qr', by.qr];
    if (!(column === 'code' ? KIOSK_CODE : KIOSK_SECRET).test(value)) return 'invalid';
    const [c] = await this.sql.all(`SELECT id_hash FROM kiosk_codes WHERE ${column} = ? AND expires_at > ? AND kiosk_id IS NULL`, [value, now]);
    if (!c) return 'invalid';
    const id = newRowId();
    // The kiosk is made only under the cap; the code is claimed only if it was; and a kiosk whose code another claim
    // took meanwhile is taken away again, so of two claims at once one adds a kiosk.
    const [made, claimed] = await this.sql.batch([
      [
        `INSERT INTO kiosks (id, org_id, name, token_hash, created_by, created_at, last_used_at) SELECT ?, ?, ?, NULL, ?, ?, ?
         WHERE (SELECT count(*) FROM kiosks WHERE org_id = ?) < ?`,
        [id, orgId, name, userId, now, now, orgId, KIOSK_LIMITS.perOrg],
      ],
      ['UPDATE kiosk_codes SET kiosk_id = ? WHERE id_hash = ? AND kiosk_id IS NULL AND expires_at > ? AND changes() = 1', [id, c.id_hash, now]],
      ['DELETE FROM kiosks WHERE id = ? AND NOT EXISTS (SELECT 1 FROM kiosk_codes WHERE kiosk_id = ?)', [id, id]],
    ]);
    if (claimed === 1) return { id, name, createdBy: await this.userName(userId), createdAt: now, lastUsedAt: now, roomId: null };
    return made === 0 ? 'limit' : 'invalid';
  }

  private async userName(userId: string): Promise<string> {
    const [u] = await this.sql.all('SELECT name FROM users WHERE id = ?', [userId]);
    return String(u?.name ?? '');
  }

  /** The organisation's kiosks that have their token, by name (AUTH-R22). */
  async list(orgId: string): Promise<KioskRow[]> {
    const rows = await this.sql.all(
      `SELECT k.id, k.name, k.created_at, k.last_used_at, k.room_id, u.name AS created_by_name FROM kiosks k LEFT JOIN users u ON u.id = k.created_by
       WHERE k.org_id = ? AND k.token_hash IS NOT NULL ORDER BY k.name, k.id`,
      [orgId],
    );
    return rows.map(kioskRow);
  }

  async rename(orgId: string, id: string, name: string): Promise<'ok' | 'not-found'> {
    return (await this.sql.run('UPDATE kiosks SET name = ? WHERE id = ? AND org_id = ?', [name, id, orgId])) === 1 ? 'ok' : 'not-found';
  }

  /**
   * Lokal (spec 04 LIVE-R64): the kiosk's room, or none. The id is the organisation's database's, not checked here: a
   * room that is not the organisation's, or one deleted, has no events, so the kiosk is then for members only.
   */
  async setRoom(orgId: string, id: string, roomId: string | null): Promise<'ok' | 'not-found'> {
    return (await this.sql.run('UPDATE kiosks SET room_id = ? WHERE id = ? AND org_id = ?', [roomId, id, orgId])) === 1 ? 'ok' : 'not-found';
  }

  /** Whether a kiosk with its token is there, in any organisation: the kiosk's page tells a removed one from another's. */
  async existsAnywhere(id: string): Promise<boolean> {
    return (await this.sql.all('SELECT 1 FROM kiosks WHERE id = ? AND token_hash IS NOT NULL', [id])).length > 0;
  }

  /** A kiosk a guest comes to (spec 04 §13): its organisation, name and room; null for one removed or never collected. */
  async guestTarget(id: string): Promise<{ orgId: string; kiosk: GuestKioskRef } | null> {
    const [r] = await this.sql.all('SELECT id, org_id, name, room_id FROM kiosks WHERE id = ? AND token_hash IS NOT NULL', [id]);
    return r ? { orgId: String(r.org_id), kiosk: { id: String(r.id), name: String(r.name), roomId: r.room_id == null ? null : String(r.room_id) } } : null;
  }

  /** Whether `id` is one of `orgId`'s kiosks, added and collected. */
  async exists(orgId: string, id: string): Promise<boolean> {
    return (await this.sql.all('SELECT 1 FROM kiosks WHERE id = ? AND org_id = ? AND token_hash IS NOT NULL', [id, orgId])).length > 0;
  }

  /** Koppla från (AUTH-R21): the kiosk and its token go, and its next request is refused. */
  async remove(orgId: string, id: string): Promise<'ok' | 'not-found'> {
    const [n] = await this.sql.batch([
      ['DELETE FROM kiosks WHERE id = ? AND org_id = ?', [id, orgId]],
      ['DELETE FROM kiosk_codes WHERE kiosk_id = ? AND changes() = 1', [id]],
    ]);
    return n === 1 ? 'ok' : 'not-found';
  }

  /** Who a kiosk's token acts as; null for any other secret, or a kiosk disconnected (AUTH-R21: no idle limit). */
  async authenticate(token: string): Promise<KioskCaller | null> {
    if (!token.startsWith(KIOSK_TOKEN_PREFIX)) return null;
    const [r] = await this.sql.all('SELECT k.id, k.org_id, k.name, k.created_at, k.last_used_at FROM kiosks k JOIN orgs o ON o.id = k.org_id WHERE k.token_hash = ?', [
      await sha256(token),
    ]);
    if (!r) return null;
    const now = this.now();
    // Written at most every 5 minutes (AUTH-R22): the list shows the day, not the second.
    if (now - Number(r.last_used_at) > 5 * 60_000) await this.sql.run('UPDATE kiosks SET last_used_at = ? WHERE id = ?', [now, r.id]);
    return { kioskId: String(r.id), orgId: String(r.org_id), name: String(r.name), createdAt: Number(r.created_at) };
  }

  /** Whether the kiosk behind `tokenHash` is still `kioskId`: a live socket's check (live-session.ts), false once disconnected. */
  async holds(tokenHash: string, kioskId: string): Promise<boolean> {
    return (await this.sql.all('SELECT 1 FROM kiosks WHERE id = ? AND token_hash = ?', [kioskId, tokenHash])).length > 0;
  }

  /** The kiosk's own answer to who it is. */
  async me(kiosk: KioskCaller): Promise<KioskMe> {
    const [o] = await this.sql.all('SELECT name FROM orgs WHERE id = ?', [kiosk.orgId]);
    return { id: kiosk.kioskId, name: kiosk.name, orgId: kiosk.orgId, orgName: String(o?.name ?? '') };
  }
}
