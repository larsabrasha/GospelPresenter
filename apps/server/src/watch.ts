import { DISPLAY_CODE } from '@gp/core';
import { THROTTLE, type Accounts, type GlobalSql } from './global/index.ts';

// Public output codes across organisations (spec 04 §6, LIVE-R30). An
// organisation's outputs are synced rows in its own database; an anonymous
// viewer has only the code, so the server keeps a global index of them.

export interface WatchTarget {
  orgId: string;
  displayId: string;
  /** For the page title (spec 04 §6). */
  orgName: string;
}

/** How long a code an output no longer has is told apart from a guess: a TV left on an old link for weeks still is. */
export const RETIRED_CODE_KEPT_MS = 30 * 24 * 60 * 60_000;

export class WatchRegistry {
  constructor(
    private sql: GlobalSql,
    private now: () => number = Date.now,
  ) {}

  /**
   * Makes the index match an organisation's outputs: its codes that are gone
   * go, new ones come. A code another organisation already holds is not
   * taken over (that output's link then answers 404 until it gets a new code;
   * with 31^7 codes this is very unlikely). A code that is gone is kept aside
   * for RETIRED_CODE_KEPT_MS: its link still answers 404, but is no guess.
   */
  async sync(orgId: string, displays: { id: string; code: string }[]): Promise<void> {
    const known = (await this.sql.all('SELECT code, display_id FROM watch_codes WHERE org_id = ?', [orgId])) as { code: string; display_id: string }[];
    const wanted = new Map(displays.map((d) => [d.code, d.id]));
    const statements: [string, unknown[]][] = [];
    const now = this.now();
    for (const k of known) {
      if (wanted.get(k.code) === k.display_id) continue;
      statements.push(['DELETE FROM watch_codes WHERE code = ? AND org_id = ?', [k.code, orgId]]);
      if (!wanted.has(k.code)) {
        statements.push(['INSERT INTO retired_watch_codes (code, retired_at) VALUES (?, ?) ON CONFLICT (code) DO UPDATE SET retired_at = excluded.retired_at', [k.code, now]]);
      }
    }
    for (const [code, displayId] of wanted) {
      if (!known.some((k) => k.code === code && k.display_id === displayId)) {
        statements.push(['INSERT INTO watch_codes (code, org_id, display_id) VALUES (?, ?, ?) ON CONFLICT (code) DO NOTHING', [code, orgId, displayId]]);
      }
    }
    if (statements.length) await this.sql.batch([...statements, ['DELETE FROM retired_watch_codes WHERE retired_at < ?', [now - RETIRED_CODE_KEPT_MS]]]);
  }

  /** Whether `code` was an output's within RETIRED_CODE_KEPT_MS. */
  async retired(code: string): Promise<boolean> {
    return (await this.sql.all('SELECT 1 FROM retired_watch_codes WHERE code = ? AND retired_at >= ?', [code, this.now() - RETIRED_CODE_KEPT_MS])).length > 0;
  }

  /** An organisation's name, which its outputs' pages show as their title. */
  async orgName(orgId: string): Promise<string> {
    const [r] = (await this.sql.all('SELECT name FROM orgs WHERE id = ?', [orgId])) as { name: string }[];
    return r?.name ?? '';
  }

  async lookup(code: string): Promise<WatchTarget | null> {
    const [r] = (await this.sql.all('SELECT w.org_id, w.display_id, o.name FROM watch_codes w LEFT JOIN orgs o ON o.id = w.org_id WHERE w.code = ?', [
      code,
    ])) as { org_id: string; display_id: string; name: string | null }[];
    return r ? { orgId: r.org_id, displayId: r.display_id, orgName: r.name ?? '' } : null;
  }
}

/**
 * A lookup that a guesser cannot repeat for ever (spec 04 §6 has no limit; a
 * code is short enough to be found by chance across many organisations).
 * An unknown code counts as a failure for the address; after 20 in 15
 * minutes the address gets nothing, a known code included, for 15 minutes.
 * Viewers with a real code never count, however many share an address, nor
 * does a code an output had (a stale link after Ny kod), nor one that is no
 * code at all (refused before the lookup: a guesser has no use for it).
 * Public outputs and saved screens count apart (`kind`), so phones guessing
 * on the church's Wi-Fi do not lock its TVs out.
 */
export async function lookupThrottled(
  registry: WatchRegistry,
  accounts: Pick<Accounts, 'throttle'>,
  code: string,
  address: string,
  kind: 'watch' | 'display',
): Promise<WatchTarget | { lockedUntil: number } | null> {
  if (!DISPLAY_CODE.test(code)) return null;
  const key = `${kind}:${address}`;
  const until = await accounts.throttle.lockedUntil([key]);
  if (until) return { lockedUntil: until };
  const target = await registry.lookup(code);
  if (!target && !(await registry.retired(code))) await accounts.throttle.fail(key, THROTTLE.address);
  return target;
}
