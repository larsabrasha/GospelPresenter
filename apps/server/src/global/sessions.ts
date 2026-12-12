// One's own sessions (D23, docs/sign-in-and-pairing.md): the devices signed in as a user, listed under Mina
// inställningar, and ending one of them there; and everyone's, for a Superadmin (Lars, 2026-12-12).
import { ACCOUNT_LIMITS, type AdminSession, type OwnSession } from '@gp/core';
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

  /**
   * Every way into an account that still works, for a Superadmin: the sign-ins as `list` has them (one row per device,
   * its organisations together) and the assistants' keys, of one user, of one organisation's (a sign-in with a session
   * there, a key acting there), or of all. The active first, then the most recently used. `currentId` is the asker's.
   */
  async listAny(filter: { userId?: string; orgId?: string }, currentId: string): Promise<AdminSession[]> {
    const now = this.now();
    const since = now - ACCOUNT_LIMITS.activeMs;
    const where: string[] = [];
    const args: unknown[] = [now - this.idleMs, now];
    // A session that may act in its organisation: a member's, or a Superadmin's visit while superadminläge is on.
    const acts = (s: string) => `(EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = ${s}.user_id AND m.org_id = ${s}.org_id) OR ${s}.super_until > ?)`;
    if (filter.userId) {
      where.push('s.user_id = ?');
      args.push(filter.userId);
    }
    if (filter.orgId) {
      where.push(`${SIGN_IN} IN (SELECT COALESCE(t.sign_in_id, t.id) FROM sessions t WHERE t.org_id = ? AND t.revoked_at IS NULL AND ${acts('t')})`);
      args.push(filter.orgId, now);
    }
    const rows = await this.sql.all(
      `SELECT s.id, ${SIGN_IN} AS sign_in, s.user_id, u.name AS user_name, s.device_name, s.created_at, s.last_used_at, s.paired_device_id, o.name AS org_name
       FROM sessions s JOIN orgs o ON o.id = s.org_id JOIN users u ON u.id = s.user_id
       WHERE s.revoked_at IS NULL AND s.last_used_at >= ?
         AND ${acts('s')}
         ${where.map((w) => `AND ${w}`).join(' ')}
       ORDER BY s.last_used_at DESC, s.id`,
      args,
    );
    const bySignIn = new Map<string, AdminSession>();
    for (const r of rows) {
      const one = bySignIn.get(String(r.sign_in));
      if (one) {
        if (!one.orgNames.includes(String(r.org_name))) one.orgNames.push(String(r.org_name));
        one.current ||= r.id === currentId;
        continue;
      }
      bySignIn.set(String(r.sign_in), {
        id: String(r.id),
        kind: r.paired_device_id ? 'paired' : 'device',
        userId: String(r.user_id),
        userName: String(r.user_name),
        deviceName: String(r.device_name),
        orgNames: [String(r.org_name)],
        createdAt: Number(r.created_at),
        lastUsedAt: Number(r.last_used_at),
        active: Number(r.last_used_at) >= since,
        current: r.id === currentId,
      });
    }
    const keys = await this.sql.all(
      `SELECT k.id, k.user_id, u.name AS user_name, k.name, k.created_at, k.last_used_at, o.name AS org_name
       FROM mcp_keys k JOIN orgs o ON o.id = k.org_id JOIN users u ON u.id = k.user_id
       WHERE 1 = 1 ${filter.userId ? 'AND k.user_id = ?' : ''} ${filter.orgId ? 'AND k.org_id = ?' : ''}`,
      [filter.userId, filter.orgId].filter(Boolean),
    );
    const assistants = keys.map(
      (k): AdminSession => ({
        id: String(k.id),
        kind: 'assistant',
        userId: String(k.user_id),
        userName: String(k.user_name),
        deviceName: String(k.name),
        orgNames: [String(k.org_name)],
        createdAt: Number(k.created_at),
        lastUsedAt: k.last_used_at === null ? null : Number(k.last_used_at),
        active: k.last_used_at !== null && Number(k.last_used_at) >= since,
        current: false,
      }),
    );
    const used = (a: AdminSession) => a.lastUsedAt ?? a.createdAt;
    return [...bySignIn.values(), ...assistants].toSorted((a, b) => Number(b.active) - Number(a.active) || used(b) - used(a));
  }

  /** Whose sign-in `sessionId` is, if it still works: for a Superadmin ending it, and to keep their own from that. */
  async owner(sessionId: string): Promise<{ userId: string; signIn: string } | null> {
    const [r] = await this.sql.all(`SELECT s.user_id, ${SIGN_IN} AS sign_in FROM sessions s WHERE s.id = ? AND s.revoked_at IS NULL`, [sessionId]);
    return r ? { userId: String(r.user_id), signIn: String(r.sign_in) } : null;
  }

  /**
   * Ends every sign-in of the user's but `keepSignIn` (a Superadmin's own, when it is theirs), as `revoke` ends one.
   * Answers the organisations whose live sockets are to be checked.
   */
  async revokeAll(userId: string, keepSignIn: string | null): Promise<string[]> {
    const signIns = await this.sql.all(`SELECT DISTINCT ${SIGN_IN} AS sign_in, s.id FROM sessions s WHERE s.user_id = ? AND s.revoked_at IS NULL`, [userId]);
    const orgIds = new Set<string>();
    const done = new Set<string>();
    for (const r of signIns) {
      const signIn = String(r.sign_in);
      if (signIn === keepSignIn || done.has(signIn)) continue;
      done.add(signIn);
      const ended = await this.revoke(userId, String(r.id));
      if (ended !== 'not-found') for (const o of ended.orgIds) orgIds.add(o);
    }
    return [...orgIds];
  }

  /** The owner of the assistant's key `keyId`. */
  async keyOwner(keyId: string): Promise<string | null> {
    const [r] = await this.sql.all('SELECT user_id FROM mcp_keys WHERE id = ?', [keyId]);
    return r ? String(r.user_id) : null;
  }
}
