// Throttling: failures (or asks) per key, and the locks they earn.
import type { GlobalSql } from './sql.ts';

/** How failures slow an attacker down (docs/assumptions.md): `free` in `windowMs`, then a lock as long as the window. */
export interface ThrottlePolicy {
  free: number;
  windowMs: number;
}

const QUARTER = 15 * 60_000;
const HOUR = 60 * 60_000;

export const THROTTLE = {
  /** Per address (setup tokens, pairing and screen codes, public output codes), and per user and organisation for screen codes. */
  address: { free: 20, windowMs: QUARTER },
  /** "Glömt hur du loggar in?" per address and per e-mail address: every ask counts, so nobody floods a mailbox. */
  recover: { free: 5, windowMs: HOUR },
  /** Per address: slows one machine making temporary screens, each a row until it is paired or a day old. */
  screen: { free: 30, windowMs: QUARTER },
  /** Bug reports per user: every one counts, so one user cannot push the others out of the kept cap. */
  report: { free: 10, windowMs: HOUR },
  /** Client errors per user: every one counts, so one client in a loop cannot flood the log. */
  clientError: { free: 30, windowMs: QUARTER },
  /**
   * OAuth clients registered per address (docs/mcp.md, "OAuth"): each is a row, and claude.ai registers from a few
   * addresses of Anthropic's for all its users, so the cap is high; one never used is dropped after a day.
   */
  oauthClient: { free: 500, windowMs: HOUR },
} satisfies Record<string, ThrottlePolicy>;

/** The answer to a key that is locked: 429 with how long to wait. */
export function tooManyAttempts(lockedUntil: number, now: number): Response {
  const seconds = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
  return new Response(JSON.stringify({ error: 'too-many-attempts', retryAfter: seconds }), {
    status: 429,
    headers: { 'content-type': 'application/json', 'retry-after': String(seconds) },
  });
}

/** The longest window of THROTTLE: a row whose window and lock are both this far behind counts for nothing. */
const LONGEST_WINDOW = Math.max(...Object.values(THROTTLE).map((p) => p.windowMs));
/** How often at most a writer deletes the rows that count for nothing. */
const SWEEP_EVERY_MS = 60_000;

/**
 * What an address is counted as: an IPv6 address its /64, since one machine is given a whole /64 to pick from; an IPv4
 * address itself, or its /24 with `ipv4Bits` 24 (a cap on what a network holds). Anything else is returned as it is.
 */
export function addressPrefix(address: string, ipv4Bits: 24 | 32 = 32): string {
  const a = address.replace(/%.*$/, '').toLowerCase();
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (v4) return ipv4Bits === 24 ? `${v4[1]}.${v4[2]}.${v4[3]}.0/24` : `${v4[1]}.${v4[2]}.${v4[3]}.${v4[4]}`;
  const groups = ipv6Groups(a);
  return groups ? `${groups.slice(0, 4).join(':')}::/64` : address;
}

/** An IPv6 address's eight groups, without leading zeros; null for anything else. */
function ipv6Groups(a: string): string[] | null {
  if (!a.includes(':') || !/^[0-9a-f:.]+$/.test(a)) return null;
  const halves = a.split('::');
  if (halves.length > 2) return null;
  // An IPv4 address at the end is the last two groups.
  const part = (s: string) => (s ? s.split(':') : []).flatMap((g) => (g.includes('.') ? ['0', '0'] : [g]));
  const head = part(halves[0]!);
  const tail = halves.length === 2 ? part(halves[1]!) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  return groups.every((g) => /^[0-9a-f]{1,4}$/.test(g)) ? groups.map((g) => parseInt(g, 16).toString(16)) : null;
}

/** A key as it is stored: what follows its first `:`, when it is an address, as `addressPrefix` counts it. */
function storedKey(key: string): string {
  const i = key.indexOf(':');
  return i < 0 ? key : key.slice(0, i + 1) + addressPrefix(key.slice(i + 1));
}

/** Failures per key, and the locks they earn. */
export class ThrottleService {
  private sweptAt = 0;

  constructor(
    private readonly sql: GlobalSql,
    private readonly now: () => number,
  ) {}

  /** Until when any of `keys` is locked (0 when none is). */
  async lockedUntil(keys: string[]): Promise<number> {
    const rows = await this.sql.all(`SELECT max(locked_until) AS t FROM auth_throttle WHERE key IN (${keys.map(() => '?').join(', ')})`, keys.map(storedKey));
    const t = Number(rows[0]?.t ?? 0);
    return t > this.now() ? t : 0;
  }

  /** Counts a failure for each of `keys`, in one batch; a failure after a key's window starts a new one. */
  async fail(keys: string | string[], p: ThrottlePolicy): Promise<void> {
    const now = this.now();
    // Now and then the rows whose window and lock have run out go, so the table holds only the recent keys.
    const sweep: [string, unknown[]][] = now - this.sweptAt >= SWEEP_EVERY_MS ? [['DELETE FROM auth_throttle WHERE locked_until <= ? AND first_at < ?', [now, now - LONGEST_WINDOW]]] : [];
    if (sweep.length) this.sweptAt = now;
    await this.sql.batch([
      ...sweep,
      ...[keys].flat().map(storedKey).flatMap((key): [string, unknown[]][] => [
        [
          `INSERT INTO auth_throttle (key, failures, first_at, locked_until) VALUES (?, 1, ?, 0)
           ON CONFLICT (key) DO UPDATE SET
             failures = CASE WHEN ? - first_at > ? THEN 1 ELSE failures + 1 END,
             first_at = CASE WHEN ? - first_at > ? THEN ? ELSE first_at END`,
          [key, now, now, p.windowMs, now, p.windowMs, now],
        ],
        ['UPDATE auth_throttle SET locked_until = ? WHERE key = ? AND failures >= ?', [now + p.windowMs, key, p.free]],
      ]),
    ]);
  }

  /**
   * An ask where every one counts (a mail sent, a report kept): the time `keys` are locked until, or 0, and then the
   * ask counted against each of them.
   */
  async count(keys: string[], p: ThrottlePolicy): Promise<number> {
    const locked = await this.lockedUntil(keys);
    if (!locked) await this.fail(keys, p);
    return locked;
  }
}
