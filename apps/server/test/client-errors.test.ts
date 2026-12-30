// An error a client caught nothing for, sent to the server's log (docs/cloudflare.md, "Logs"), on every adapter.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClientErrorReport } from '@gp/core';
import { api, setRole, startAdapter, tokenOf, waitFor, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

const report: ClientErrorReport = { message: 'TypeError: null-property', stack: 'index.js:12:3', where: '/presentations/*', version: 'f88d45a' };
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';

describe.each(adapters)('%s adapter: client errors', (adapterName) => {
  let h: Harness;
  const logged: Record<string, unknown>[] = [];
  /** The event `match` finds, once it is written: workerd's lines come a moment after the answer. */
  const event = async (match: (e: Record<string, unknown>) => boolean) => {
    await waitFor(async () => logged.some(match), 5000);
    return logged.find(match);
  };

  beforeAll(async () => {
    h = await startAdapter(adapterName, { log: (e) => logged.push(e) });
    await setRole(h, 'alice', 'org-1', 'user');
  }, 60_000);

  afterAll(async () => {
    await h?.close();
  });

  it('takes a signed-in member’s report', async () => {
    const r = await api(h, 'POST', '/api/client-errors', { user: 'alice', org: 'org-1', body: report });

    expect(r.status).toBe(200);
  });

  it('writes the report to the log with the organisation and the browser, never who sent it', async () => {
    const where = '/admin/songs/*';

    await api(h, 'POST', '/api/client-errors', { user: 'alice', org: 'org-1', body: { ...report, where }, headers: { 'user-agent': SAFARI } });

    expect(await event((e) => e.where === where)).toEqual({ event: 'client-error', orgId: 'org-1', paired: false, browser: 'Safari 27 iOS', ...report, where });
  });

  it('writes a sync that stands still as an event of its own, with its cause, how long and how old', async () => {
    const stalled: ClientErrorReport = { kind: 'sync-stalled', message: 'sync-stalled: offline', stack: null, where: '/', version: 'f88d45a', numbers: { minutes: 10, pending: 3 }, ageMs: 60_000 };

    await api(h, 'POST', '/api/client-errors', { user: 'alice', org: 'org-1', body: stalled, headers: { 'user-agent': SAFARI } });

    const { kind, ...fields } = stalled;
    expect(await event((e) => e.event === 'sync-stalled')).toEqual({ event: kind, orgId: 'org-1', paired: false, browser: 'Safari 27 iOS', ...fields });
  });

  it('takes a report with fields it does not know, as a newer client sends', async () => {
    const r = await api(h, 'POST', '/api/client-errors', { user: 'alice', org: 'org-1', body: { ...report, something: 'new', numbers: { mb: 3, more: 'new' } } });

    expect(r.status).toBe(200);
  });

  it('refuses a report from no session', async () => {
    const r = await api(h, 'POST', '/api/client-errors', { body: report });

    expect(r.status).toBe(401);
  });

  it('refuses more than thirty in a quarter of an hour from one user, so nobody floods the log', async () => {
    await setRole(h, 'flood', 'org-1', 'user');
    const sent: number[] = [];
    for (let i = 0; i < 31; i++) sent.push((await api(h, 'POST', '/api/client-errors', { user: 'flood', org: 'org-1', body: report })).status);

    expect(sent).toEqual([...Array<number>(30).fill(200), 429]);
  });

  it('refuses a report longer than the limits', async () => {
    const r = await api(h, 'POST', '/api/client-errors', { user: 'alice', org: 'org-1', body: { ...report, message: 'x'.repeat(501) } });

    expect(r.status).toBe(400);
  });

  it('writes an error nothing caught on the server with where it happened and in which organisation, and answers it as an error of the server', async () => {
    const r = await fetch(`${h.url}/api/sync/push`, { method: 'POST', headers: { authorization: `Bearer ${tokenOf(h, 'org-1', 'alice')}`, 'content-type': 'application/json' }, body: '{not json' });

    expect([r.status, await r.json()]).toEqual([500, { error: 'internal' }]);
    expect(await event((e) => e.event === 'server-error')).toMatchObject({ orgId: 'org-1', method: 'POST', path: '/api/sync/push', error: 'SyntaxError', code: 'invalid-json' });
  });
});
