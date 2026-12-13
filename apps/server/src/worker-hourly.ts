import type { LegacyUser } from '@gp/core';

// The Worker's hourly trigger (wrangler's `crons`): for each organisation, its object makes the nightly backup
// (backup-r2.ts), when the Worker has the buckets for it, and fetches the subscribed calendars that are due
// (calendar-subscriptions.ts). One organisation failing is logged and the next goes on.

/** What the hour needs of the Worker: the organisations, each one's object, its users for a backup, and the log. */
export interface Hourly {
  orgs: Record<string, unknown>[];
  object: (orgId: string) => { fetch: (url: string, init: RequestInit) => Promise<Response> };
  /** The users a backup names, or null where the Worker makes no backups. */
  backupUsers: ((orgId: string) => Promise<LegacyUser[]>) | null;
  budget: number;
  log: (e: Record<string, unknown>) => void;
}

export async function hourly(h: Hourly) {
  for (const org of h.orgs) {
    const orgId = String(org.id);
    const object = h.object(orgId);
    if (h.backupUsers)
      try {
        const body = JSON.stringify({ orgId, orgName: String(org.name), users: await h.backupUsers(orgId), budget: h.budget });
        const report = (await (await object.fetch('https://org/internal/backup', { method: 'POST', body })).json()) as Record<string, unknown>;
        if (report.made || report.copied || (report.gone as unknown[]).length) h.log({ event: 'backup', orgId, ...report });
      } catch (e) {
        h.log({ event: 'backup-failed', orgId, error: String(e) });
      }
    try {
      const report = (await (await object.fetch('https://org/internal/subscriptions', { method: 'POST' })).json()) as { fetched: number };
      if (report.fetched) h.log({ event: 'subscriptions', orgId, ...report });
    } catch (e) {
      h.log({ event: 'subscriptions-failed', orgId, error: String(e) });
    }
  }
}
