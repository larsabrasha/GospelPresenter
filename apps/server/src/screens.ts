import { DISPLAY_CODE, SCREEN_ID, SCREEN_PAIRING_MS, SCREEN_PIN, SCREEN_TOKEN } from '@gp/core';
import { b64url, newDigits } from './crypto.ts';
import type { GlobalSql } from './global/index.ts';

// Temporary screens (spec 04 §5, LIVE-R28). A TV that opens `/display` gets
// an id, its only credential, and a four-digit code to show. An operator who
// types the code, or a TV that opens the operator's QR token, pairs the screen
// with that operator's organisation. Kept in the global tables, since an
// unpaired screen belongs to no organisation yet. An Admin who types the code
// under Lägg till enhet makes it a saved screen instead (LIVE-R70): its TV is
// told the output code once the organisation's `displays` row holds it.

/** A screen nobody paired is forgotten after a day; one that was paired, when its session lets it go. */
const UNPAIRED_KEPT_MS = 24 * 60 * 60_000;

/** How many codes one network (an IPv4 /24, an IPv6 /64) holds at once: no church waits with this many TVs unpaired. */
export const PINS_PER_NETWORK = 20;

/** `saving`: its code was typed under Lägg till enhet, and the output's row is waited for; `saved`: the output's code, for good. */
export type ScreenStart = { id: string; pin: string; expiresAt: number } | { id: string; paired: true } | { id: string; saving: true } | { id: string; saved: string };

const secret = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export class ScreenRegistry {
  constructor(
    private sql: GlobalSql,
    private now: () => number = Date.now,
  ) {}

  /**
   * A screen's state, for the TV: its code while unpaired (a new one once the
   * old has run out), or that it is paired. `id` is the one the tab kept; an
   * unknown one gets a new screen. `network` is where it asks from
   * (`addressPrefix` at /24): one holds at most PINS_PER_NETWORK codes.
   * `issued` when a code was handed out (a new screen, or a new code for it);
   * 'no-free-code' when none was found, 'too-many' when the network holds its share.
   */
  async start(id: string | null, network: string): Promise<{ screen: ScreenStart; issued: boolean } | 'no-free-code' | 'too-many'> {
    const now = this.now();
    const [known] = id && SCREEN_ID.test(id) ? ((await this.sql.all('SELECT id, pin, pin_expires, org_id, save_code, save_org FROM screens WHERE id = ?', [id])) as unknown as Row[]) : [];
    if (known?.org_id) return { screen: { id: known.id, paired: true }, issued: false };
    if (known?.save_code) {
      const saved = await this.saved(known);
      if (saved) return { screen: saved, issued: false };
    }
    if (known?.pin && Number(known.pin_expires) > now) return { screen: { id: known.id, pin: known.pin, expiresAt: Number(known.pin_expires) }, issued: false };
    const [held] = await this.sql.all('SELECT count(*) AS n FROM screens WHERE network = ? AND pin_expires > ? AND org_id IS NULL', [network, now]);
    if (Number(held?.n ?? 0) >= PINS_PER_NETWORK) return 'too-many';
    // Only when a code is handed out, not on every poll: old unpaired screens and expired tokens go; a used
    // token waits a day for its dialog to ask, then goes too.
    await this.sql.batch([
      ['DELETE FROM screens WHERE org_id IS NULL AND created_at < ?', [now - UNPAIRED_KEPT_MS]],
      ['DELETE FROM screen_tokens WHERE expires < ? AND (screen_id IS NULL OR expires < ?)', [now, now - UNPAIRED_KEPT_MS]],
    ]);
    const screenId = known?.id ?? secret();
    const expiresAt = now + SCREEN_PAIRING_MS;
    for (let attempt = 0; attempt < 20; attempt++) {
      const pin = newDigits(6);
      // Nor one a kiosk waiting to be added shows: Lägg till enhet takes either by its six digits (LIVE-R70).
      const [taken] = (await this.sql.all(
        'SELECT 1 FROM screens WHERE pin = ? AND pin_expires > ? UNION ALL SELECT 1 FROM kiosk_codes WHERE code = ? AND expires_at > ? AND kiosk_id IS NULL',
        [pin, now, pin, now],
      )) as unknown[];
      if (taken) continue;
      // An expired code that is still in a row gives way; then this screen takes it. A code another
      // screen took since the check stays its own: the unique pin makes this batch fail, and another is tried.
      try {
        await this.sql.batch([
          ['UPDATE screens SET pin = NULL, pin_expires = NULL WHERE pin = ? AND pin_expires <= ?', [pin, now]],
          [
            'INSERT INTO screens (id, pin, pin_expires, org_id, created_at, network) VALUES (?, ?, ?, NULL, ?, ?) ON CONFLICT (id) DO UPDATE SET pin = excluded.pin, pin_expires = excluded.pin_expires, network = excluded.network, save_code = NULL, save_org = NULL',
            [screenId, pin, expiresAt, now, network],
          ],
        ]);
      } catch {
        continue;
      }
      return { screen: { id: screenId, pin, expiresAt }, issued: true };
    }
    return 'no-free-code';
  }

  /** A TV that opened the operator's QR code: a new screen, paired at once. Null for an unknown, used or expired token. */
  async startWithToken(token: string): Promise<string | null> {
    if (!SCREEN_TOKEN.test(token)) return null;
    const now = this.now();
    const [t] = (await this.sql.all('SELECT org_id FROM screen_tokens WHERE token = ? AND expires > ? AND screen_id IS NULL', [token, now])) as { org_id: string }[];
    if (!t) return null;
    const id = secret();
    // Single use (LIVE-R28): only the update that finds it unused pairs.
    const [used] = await this.sql.batch([
      ['UPDATE screen_tokens SET screen_id = ? WHERE token = ? AND screen_id IS NULL', [id, token]],
      ['INSERT INTO screens (id, pin, pin_expires, org_id, created_at) SELECT ?, NULL, NULL, ?, ? WHERE changes() = 1', [id, t.org_id, now]],
    ]);
    return used === 1 ? id : null;
  }

  /** The operator typed a code: the screen showing it is paired with the organisation. Null for a wrong or expired code. */
  async claimPin(pin: string, orgId: string): Promise<string | null> {
    if (!SCREEN_PIN.test(pin)) return null;
    const [s] = (await this.sql.all('SELECT id FROM screens WHERE pin = ? AND pin_expires > ? AND org_id IS NULL', [pin, this.now()])) as { id: string }[];
    if (!s) return null;
    const changed = await this.sql.run('UPDATE screens SET org_id = ?, pin = NULL, pin_expires = NULL WHERE id = ? AND org_id IS NULL', [orgId, s.id]);
    return changed === 1 ? s.id : null;
  }

  /**
   * A screen whose code was typed under Lägg till enhet: told its output's code once the organisation's row holds it,
   * and again on every ask after, as an answer the TV never got is asked for again; the row goes with the day-old
   * unpaired ones (`start`). Waiting until SCREEN_PAIRING_MS have passed without the row (an Admin's client offline,
   * or one that never pushed), and after that null: the TV gets a new code.
   */
  private async saved(known: Row): Promise<ScreenStart | null> {
    const [held] = await this.sql.all('SELECT 1 FROM watch_codes WHERE code = ? AND org_id = ?', [known.save_code, known.save_org]);
    if (held) {
      // No longer a code waiting: it does not count against its network (PINS_PER_NETWORK).
      if (known.pin_expires !== null) await this.sql.run('UPDATE screens SET pin_expires = NULL WHERE id = ?', [known.id]);
      return { id: known.id, saved: known.save_code! };
    }
    return Number(known.pin_expires) > this.now() ? { id: known.id, saving: true } : null;
  }

  /**
   * Lägg till enhet with the six digits a TV shows (LIVE-R70): the screen showing them will open as the saved screen
   * `code`, the output the Admin's client makes. False for a wrong or expired code, or a code the client cannot have made.
   */
  async savePin(pin: string, orgId: string, code: string): Promise<boolean> {
    if (!SCREEN_PIN.test(pin) || !DISPLAY_CODE.test(code)) return false;
    const now = this.now();
    const changed = await this.sql.run(
      'UPDATE screens SET pin = NULL, pin_expires = ?, save_code = ?, save_org = ? WHERE pin = ? AND pin_expires > ? AND org_id IS NULL AND save_code IS NULL',
      [now + SCREEN_PAIRING_MS, code, orgId, pin, now],
    );
    return changed === 1;
  }

  /**
   * Lägg till enhet closed before the device was named (LIVE-R70, Esc cancels): the TV held for `code` is let go, and
   * shows a new code at its next ask. Not once the organisation holds the code: the output was made after all.
   */
  async unsave(orgId: string, code: string): Promise<void> {
    if (!DISPLAY_CODE.test(code)) return;
    await this.sql.run(
      `UPDATE screens SET save_code = NULL, save_org = NULL, pin_expires = NULL WHERE save_code = ? AND save_org = ? AND org_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM watch_codes WHERE code = ? AND org_id = ?)`,
      [code, orgId, code, orgId],
    );
  }

  /** A QR token for the pairing dialog: single use, ten minutes (LIVE-R28). */
  async newToken(orgId: string): Promise<{ token: string; expiresAt: number }> {
    const token = secret();
    const expiresAt = this.now() + SCREEN_PAIRING_MS;
    await this.sql.run('INSERT INTO screen_tokens (token, org_id, expires, screen_id) VALUES (?, ?, ?, NULL)', [token, orgId, expiresAt]);
    return { token, expiresAt };
  }

  /** The screen a token paired, once a TV used it; the token is then gone. Null while unused, or not this organisation's. */
  async tokenUsed(token: string, orgId: string): Promise<string | null> {
    if (!SCREEN_TOKEN.test(token)) return null;
    const [t] = (await this.sql.all('SELECT screen_id FROM screen_tokens WHERE token = ? AND org_id = ? AND screen_id IS NOT NULL', [token, orgId])) as {
      screen_id: string;
    }[];
    if (!t) return null;
    await this.sql.run('DELETE FROM screen_tokens WHERE token = ?', [token]);
    return t.screen_id;
  }

  /**
   * A dialog closed, or renewed its token: the token can no longer pair (LIVE-R28).
   * Returns the screen a TV paired with it since the dialog last asked, which no session took in: the caller lets it go.
   */
  async dropToken(token: string, orgId: string): Promise<string | null> {
    const [t] = (await this.sql.all('SELECT screen_id FROM screen_tokens WHERE token = ? AND org_id = ?', [token, orgId])) as { screen_id: string | null }[];
    await this.sql.run('DELETE FROM screen_tokens WHERE token = ? AND org_id = ?', [token, orgId]);
    return t?.screen_id ?? null;
  }

  /** The organisation a screen is paired with, if any, and its name for the page title. */
  async orgOf(id: string): Promise<{ orgId: string; orgName: string } | null> {
    if (!SCREEN_ID.test(id)) return null;
    const [s] = (await this.sql.all('SELECT s.org_id, o.name FROM screens s LEFT JOIN orgs o ON o.id = s.org_id WHERE s.id = ? AND s.org_id IS NOT NULL', [id])) as {
      org_id: string;
      name: string | null;
    }[];
    return s ? { orgId: s.org_id, orgName: s.name ?? '' } : null;
  }

  /** Screens a session let go: they are forgotten, and their TVs start again with a new code. */
  async release(ids: string[]): Promise<void> {
    if (ids.length) await this.sql.batch(ids.map((id) => ['DELETE FROM screens WHERE id = ?', [id]] as [string, unknown[]]));
  }
}

interface Row {
  id: string;
  pin: string | null;
  pin_expires: number | null;
  org_id: string | null;
  save_code: string | null;
  save_org: string | null;
}
