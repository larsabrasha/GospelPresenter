// One's own sessions (D23, docs/sign-in-and-pairing.md): the devices signed in as a user, listed under Mina
// inställningar, and ending one of them there.
import type { OwnSession } from '@gp/core';
import type { GlobalSql } from './sql.ts';

/** A session's sign-in: its own id when it was made before sessions named one (global schema 17). */
const SIGN_IN = 'COALESCE(s.sign_in_id, s.id)';

export class SessionService {
  constructor(
    private sql: GlobalSql,
    private now: () => number,
    private idleMs: number,
  ) {}

  /**
   * The user's sign-ins that still let a device in, one per device: each session not ended, used within the idle
   * limit (as `MemberService.sessionByHash` refuses them), and in an organisation the user may act in (a member, or
   * a Superadmin's visit while superadminläge is on). The caller's own first, then the most recently used.
   */
  async list(userId: string, currentId: string): Promise<OwnSession[]> {
    const now = this.now();
    const rows = await this.sql.all(
      `SELECT s.id, ${SIGN_IN} AS sign_in, s.device_name, s.created_at, s.last_used_at, o.name AS org_name
       FROM sessions s JOIN orgs o ON o.id = s.org_id
       WHERE s.user_id = ? AND s.revoked_at IS NULL AND s.last_used_at >= ?
         AND (EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = s.user_id AND m.org_id = s.org_id) OR s.super_until > ?)
       ORDER BY s.last_used_at DESC, s.id`,
      [userId, now - this.idleMs, now],
    );
    const bySignIn = new Map<string, OwnSession>();
    for (const r of rows) {
      const one = bySignIn.get(String(r.sign_in));
      const current = r.id === currentId;
      if (one) {
        if (!one.orgNames.includes(String(r.org_name))) one.orgNames.push(String(r.org_name));
        one.current ||= current;
        continue;
      }
      bySignIn.set(String(r.sign_in), {
        id: String(r.id),
        deviceName: String(r.device_name),
        orgNames: [String(r.org_name)],
        createdAt: Number(r.created_at),
        lastUsedAt: Number(r.last_used_at),
        current,
      });
    }
    // The rows came latest used first, so a stable sort keeps that order behind the caller's own.
    return [...bySignIn.values()].toSorted((a, b) => Number(b.current) - Number(a.current));
  }

  /**
   * Ends one of the user's own sign-ins: every session it made (one per organisation the device switched to), and,
   * for a device paired at a desktop host, its pairing, as Enheter's Koppla från does, so it pairs again. The device is
   * refused from its next request. Answers the organisations whose live sockets are to be checked; `not-found` for
   * another's session or one already ended.
   */
  async revoke(userId: string, sessionId: string): Promise<{ orgIds: string[] } | 'not-found'> {
    const [r] = await this.sql.all(`SELECT ${SIGN_IN} AS sign_in, s.paired_device_id FROM sessions s WHERE s.id = ? AND s.user_id = ? AND s.revoked_at IS NULL`, [
      sessionId,
      userId,
    ]);
    if (!r) return 'not-found';
    const signIn = String(r.sign_in);
    const paired = (r.paired_device_id as string | null) ?? null;
    const ended = await this.sql.all(`SELECT DISTINCT s.org_id FROM sessions s WHERE s.user_id = ? AND ${SIGN_IN} = ? AND s.revoked_at IS NULL`, [userId, signIn]);
    const now = this.now();
    await this.sql.batch([
      [`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND COALESCE(sign_in_id, id) = ? AND revoked_at IS NULL`, [now, userId, signIn]],
      ...(paired
        ? ([
            ['UPDATE paired_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [now, paired]],
            ['UPDATE sessions SET revoked_at = ? WHERE paired_device_id = ? AND revoked_at IS NULL', [now, paired]],
          ] as [string, unknown[]][])
        : []),
    ]);
    return { orgIds: ended.map((e) => String(e.org_id)) };
  }
}
