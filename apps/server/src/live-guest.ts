import {
  GUEST_CONTROL_SETTING,
  GUEST_LIMITS,
  plannedIn,
  REMOTE_CONTROL_SETTING,
  remoteControlPolicy,
  type GuestEntry,
  type GuestKiosk,
  type GuestPlanned,
  type LiveClientMessage,
  type LiveServerMessage,
  type LiveSessionInfo,
  type PlannedHere,
} from '@gp/core';
import { newDigits } from './crypto.ts';
import type { GuestKioskRef } from './global/kiosks.ts';
import type { LiveSocket } from './live-socket.ts';
import { relay } from './live-relay.ts';
import type { LiveStore, SessionRow } from './live-tables.ts';

// A guest at a kiosk (spec 04 LIVE-R63 to R68; docs/kiosk.md "Without an account"): a phone with no account presents
// what is planned in the kiosk's room now. The server checks every code a guest sends itself, so a guest's wrong tries
// count by address and never against the kiosk's own limit (LIVE-R61), and holds the guest's token on the kiosk's
// session row: one guest at a time, the last one in, until the kiosk shows anything else or goes free (AUTH-R23).

/** Why a guest was refused, as the route answers it. */
export interface GuestRefusal {
  status: 400 | 403 | 409 | 429;
  error: 'guest-off' | 'offline' | 'nothing-planned' | 'code-invalid' | 'busy' | 'too-many-attempts';
  retryAfter?: number;
}

/** A new guest's token and its hash (`sha256`), made by the route before the organisation's queue. */
export interface NewGuestToken {
  token: string;
  hash: string;
}

/** The kiosk's id a guest's socket stands for: its user id is `guest:{kioskId}` (AUTH-R23). */
const kioskOf = (s: LiveSocket) => (s.userId.startsWith('guest:') ? s.userId.slice('guest:'.length) : null);
const json = <T>(v: string | null, fallback: T): T => (v ? (JSON.parse(v) as T) : fallback);
const DAY_MS = 24 * 60 * 60_000;

export class GuestDesk {
  constructor(
    private store: LiveStore,
    private sockets: () => LiveSocket[],
    private broadcast: () => void,
    private now: () => number,
  ) {}

  private setting(id: string): string | undefined {
    return (this.store.query('SELECT value FROM org_settings WHERE id = ?', [id])[0] as { value: string } | undefined)?.value;
  }

  /** Whether guests are let in now (LIVE-R63): Styrning utan konto on, and remote control not Aldrig (LIVE-R57). */
  private on(): boolean {
    return this.setting(GUEST_CONTROL_SETTING) === 'on' && remoteControlPolicy(this.setting(REMOTE_CONTROL_SETTING)) !== 'never';
  }

  /** The kiosk's session, with the kiosk's socket online; one from before a restart, frozen, is left out. */
  private session(kioskId: string): SessionRow | undefined {
    const online = new Set(this.sockets().filter((s) => s.role === 'kiosk' && s.userId === kioskId).flatMap((s) => s.owns));
    return (this.store.query('SELECT * FROM live_sessions WHERE kiosk = 1 AND owner_user_id = ?', [kioskId]) as unknown as SessionRow[]).find((r) => online.has(r.id));
  }

  /** What is planned in `roomId` at `at` (LIVE-R64), by the church's wall clock. */
  private planned(roomId: string, at: number): PlannedHere | null {
    return plannedIn((sql, params) => this.store.query(sql, params), roomId, at);
  }

  /** Whether a guest may take over what `row` shows (LIVE-R64): it was planned in the room when the kiosk opened it. */
  private mayTake(k: GuestKioskRef, row: SessionRow): boolean {
    return !!k.roomId && row.presentation_id !== null && this.planned(k.roomId, row.opened_at)?.presentationId === row.presentation_id;
  }

  /** What a guest's page shows (spec 04 §12, §13). */
  state(k: GuestKioskRef): GuestKiosk {
    if (!this.on() || !k.roomId) return { state: 'off' };
    const row = this.session(k.id);
    if (!row) return { state: 'offline', name: k.name };
    const show = (p: PlannedHere | null): GuestPlanned | null => (p ? { presentationId: p.presentationId, presentationName: p.presentationName, title: p.title, date: p.date, time: p.time, endTime: p.endTime, startsAt: p.startsAt } : null);
    if (row.presentation_id === null) return { state: 'free', name: k.name, planned: show(this.planned(k.roomId, this.now())) };
    return { state: 'presenting', name: k.name, planned: this.mayTake(k, row) ? show(this.planned(k.roomId, row.opened_at)) : null };
  }

  // ------------------------------------------------------------ coming in

  /**
   * The free kiosk's QR code (LIVE-R65): its code, which the server finds among the session's hashes (`codeHash`, the
   * code's SHA-256 in hex), and the presentation planned here now, nothing else. Taken, the kiosk opens it on black.
   */
  open(k: GuestKioskRef, req: { code: string; presentationId: string }, codeHash: string, t: NewGuestToken): GuestEntry | GuestRefusal {
    const row = this.entry(k);
    if ('error' in row) return row;
    if (row.presentation_id !== null) return { status: 409, error: 'busy' };
    if (!json<string[]>(row.codes, []).includes(codeHash.slice(0, 32))) return { status: 400, error: 'code-invalid' };
    const planned = this.planned(k.roomId!, this.now());
    if (planned?.presentationId !== req.presentationId) return { status: 409, error: 'nothing-planned' };
    return this.letIn(row, planned.presentationId, req.code, t);
  }

  /**
   * The printed QR code's page asks for digits (LIVE-R66): on a presenting kiosk whose presentation a guest may have,
   * the kiosk shows six in a corner, one set at a time, a new one at most every GUEST_LIMITS.digitsEveryMs. On a free
   * kiosk the page takes the six under its QR code, and nothing is shown. Every ask counts toward LIVE-R67's limit.
   */
  askDigits(k: GuestKioskRef, address: string): 'ok' | GuestRefusal {
    const row = this.entry(k);
    if ('error' in row) return row;
    const locked = this.lockedFor(k.id, row, address);
    if (locked) return locked;
    if (row.presentation_id === null || !this.mayTake(k, row)) return { status: 409, error: 'nothing-planned' };
    const paused = this.count(this.runKey(k.id, row, address), GUEST_LIMITS.tries, DAY_MS, GUEST_LIMITS.pauseMs);
    if (paused) return paused;
    const now = this.now();
    const shown = row.take_digits && row.take_at !== null && now - row.take_at < GUEST_LIMITS.digitsMs;
    if (shown) return 'ok';
    if (row.take_at !== null && now - row.take_at < GUEST_LIMITS.digitsEveryMs) {
      return { status: 429, error: 'too-many-attempts', retryAfter: Math.ceil((row.take_at + GUEST_LIMITS.digitsEveryMs - now) / 1000) };
    }
    const digits = newDigits(6);
    this.store.query('UPDATE live_sessions SET take_digits = ?, take_at = ? WHERE id = ?', [digits, now, row.id]);
    this.toKiosk(row, { type: 'take-digits', sessionId: row.id, digits });
    return 'ok';
  }

  /**
   * The digits typed on the printed QR code's page (LIVE-R66): the six under a free kiosk's QR code open what is planned
   * here now; the set a presenting kiosk shows takes its presentation over, and the guest before loses its token.
   * Wrong ones count by address: GUEST_LIMITS.wrong in a minute stop it for a minute, and each toward LIVE-R67's limit.
   */
  claim(k: GuestKioskRef, digits: string, address: string, t: NewGuestToken): GuestEntry | GuestRefusal {
    const row = this.entry(k);
    if ('error' in row) return row;
    const locked = this.lockedFor(k.id, row, address);
    if (locked) return locked;
    const now = this.now();
    if (row.presentation_id === null) {
      const planned = this.planned(k.roomId!, now);
      if (!planned) return { status: 409, error: 'nothing-planned' };
      if (json<string[]>(row.digits, []).includes(digits)) return this.letIn(row, planned.presentationId, digits, t);
    } else if (row.take_digits === digits && row.take_at !== null && now - row.take_at < GUEST_LIMITS.digitsMs && this.mayTake(k, row)) {
      this.store.query('UPDATE live_sessions SET take_digits = NULL WHERE id = ?', [row.id]);
      this.toKiosk(row, { type: 'take-digits', sessionId: row.id, digits: null });
      this.store.query('DELETE FROM live_guest_tries WHERE key = ?', [this.runKey(k.id, row, address)]); // a take-over does not count
      return this.letIn(row, row.presentation_id, null, t);
    }
    return (
      this.count(`wrong:${k.id}:${address}`, GUEST_LIMITS.wrong, GUEST_LIMITS.wrongWindowMs, GUEST_LIMITS.wrongWindowMs) ??
      this.count(this.runKey(k.id, row, address), GUEST_LIMITS.tries, DAY_MS, GUEST_LIMITS.pauseMs) ?? { status: 400, error: 'code-invalid' }
    );
  }

  /** The kiosk's session a guest may come in on: guests let in, and the kiosk online. */
  private entry(k: GuestKioskRef): SessionRow | GuestRefusal {
    if (!this.on() || !k.roomId) return { status: 403, error: 'guest-off' };
    return this.session(k.id) ?? { status: 409, error: 'offline' };
  }

  /**
   * The guest in: its token's hash on the session, for `presentationId`, in place of any guest's before (AUTH-R23). With
   * `code`, the free kiosk is told to open it with the code, checked here already.
   */
  private letIn(row: SessionRow, presentationId: string, code: string | null, t: NewGuestToken): GuestEntry {
    this.store.query('UPDATE live_sessions SET guest_hash = ?, guest_presentation = ?, guest_at = ? WHERE id = ?', [t.hash, presentationId, this.now(), row.id]);
    if (code) this.toKiosk(row, { type: 'open-command', sessionId: row.id, presentationId, code });
    this.broadcast(); // the guest before sees its session no more
    return { token: t.token, sessionId: row.id, presentationId };
  }

  private toKiosk(row: SessionRow, m: LiveServerMessage) {
    relay(this.sockets().filter((s) => s.owns.includes(row.id)), JSON.stringify(m));
  }

  // ------------------------------------------------------------ the tries (LIVE-R66, R67)

  /** LIVE-R67's count is per presentation, or per stand free between two: `opened_at` names it. */
  private runKey(kioskId: string, row: SessionRow, address: string) {
    return `run:${kioskId}:${row.opened_at}:${address}`;
  }

  /** The refusal while `address` is stopped for wrong digits or paused for too many tries; null when it is not. */
  private lockedFor(kioskId: string, row: SessionRow, address: string): GuestRefusal | null {
    const keys = [`wrong:${kioskId}:${address}`, this.runKey(kioskId, row, address)];
    const [r] = this.store.query(`SELECT max(locked_until) AS t FROM live_guest_tries WHERE key IN (?, ?)`, keys) as { t: number | null }[];
    const until = Number(r?.t ?? 0);
    return until > this.now() ? { status: 429, error: 'too-many-attempts', retryAfter: Math.ceil((until - this.now()) / 1000) } : null;
  }

  /**
   * Counts a try under `key`: the `free`th within `windowMs` locks it for `lockMs` and starts the count again, and is
   * refused. Rows a day old go as the next is counted.
   */
  private count(key: string, free: number, windowMs: number, lockMs: number): GuestRefusal | null {
    const now = this.now();
    this.store.query('DELETE FROM live_guest_tries WHERE first_at < ? AND locked_until < ?', [now - DAY_MS, now]);
    const [r] = this.store.query('SELECT n, first_at FROM live_guest_tries WHERE key = ?', [key]) as { n: number; first_at: number }[];
    const n = r && now - r.first_at <= windowMs ? r.n + 1 : 1;
    const locked = n >= free;
    this.store.query(
      `INSERT INTO live_guest_tries (key, n, first_at, locked_until) VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET n = excluded.n, first_at = excluded.first_at, locked_until = excluded.locked_until`,
      [key, locked ? 0 : n, n === 1 || locked ? now : r!.first_at, locked ? now + lockMs : 0],
    );
    return locked ? { status: 429, error: 'too-many-attempts', retryAfter: Math.ceil(lockMs / 1000) } : null;
  }

  // ------------------------------------------------------------ a guest's token in use

  /**
   * The presentation the guest's token `tokenHash` controls on `kioskId`'s session, or null once it holds no more
   * (AUTH-R23): while the kiosk shows it, or, still free, for GUEST_LIMITS.openMs after the guest came in to open it.
   */
  presentationOf(kioskId: string, tokenHash: string | null): string | null {
    if (!tokenHash || !this.on()) return null;
    const [r] = this.store.query(
      `SELECT guest_presentation FROM live_sessions WHERE kiosk = 1 AND owner_user_id = ? AND guest_hash = ?
         AND (presentation_id = guest_presentation OR (presentation_id IS NULL AND guest_at > ?))`,
      [kioskId, tokenHash, this.now() - GUEST_LIMITS.openMs],
    ) as { guest_presentation: string }[];
    return r?.guest_presentation ?? null;
  }

  /** Whether a guest's socket may send `msg` (LIVE-R68): a command to its kiosk's session within the presentation, or `end`. */
  mayCommand(s: LiveSocket, msg: Exclude<LiveClientMessage, { type: 'ping' }>): boolean {
    const kioskId = kioskOf(s);
    if (!kioskId || msg.type === 'own' || msg.type === 'open' || this.presentationOf(kioskId, s.tokenHash ?? null) === null) return false;
    return this.store.query('SELECT 1 FROM live_sessions WHERE id = ? AND kiosk = 1 AND owner_user_id = ?', [msg.sessionId, kioskId]).length > 0;
  }

  /**
   * The sessions message `snapshot` as `s` sees it: a guest only its kiosk's session, while its token holds, without its
   * codes or outputs; none after (spec 01 PERM-R12). Anyone else sees it whole.
   */
  seen(s: LiveSocket, snapshot: string): string {
    if (s.role !== 'guest') return snapshot;
    const kioskId = kioskOf(s);
    const m = JSON.parse(snapshot) as Extract<LiveServerMessage, { type: 'sessions' }>;
    const mine = kioskId && this.presentationOf(kioskId, s.tokenHash ?? null) !== null;
    const sessions = mine ? m.sessions.filter((x) => x.kiosk === kioskId).map((x): LiveSessionInfo => ({ ...x, codes: [], outputs: [] })) : [];
    return JSON.stringify({ type: 'sessions', sessions, online: [], screens: [] } satisfies LiveServerMessage);
  }

  /** Styrning utan konto off, or remote control Aldrig: every guest's token ends (AUTH-R23), not to come back when it is on again. */
  settingsChanged() {
    if (!this.on()) this.store.query('UPDATE live_sessions SET guest_hash = NULL, guest_presentation = NULL, take_digits = NULL WHERE guest_hash IS NOT NULL OR take_digits IS NOT NULL');
  }
}
