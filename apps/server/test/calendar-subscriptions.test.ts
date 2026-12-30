// Subscribed calendars (docs/calendars.md, "Subscriptions"): the server fetches an Admin's subscription at once when
// asked, and every due one on its hourly work, and writes their events for every device, against every server adapter.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MutationError } from '@gp/core';
import { fetchedAndRead } from '../src/calendar-subscriptions.ts';
import { api, device, serverDump, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const HOLIDAYS = 'BEGIN:VCALENDAR\r\nX-WR-CALNAME:Helgdagar\r\nBEGIN:VEVENT\r\nUID:xmas\r\nDTSTART;VALUE=DATE:20991225\r\nSUMMARY:Juldagen\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const FILES: Record<string, [string, string]> = {
  '/holidays.ics': ['text/calendar', HOLIDAYS],
  '/page.html': ['text/html', '<html><body>Inte en kalender</body></html>'],
};

let files: Server;
let filesUrl: string;
/** How many times each address was asked for, its query naming the organisation that asked. */
const asked = new Map<string, number>();
beforeAll(async () => {
  files = createServer((req, res) => {
    asked.set(req.url ?? '', (asked.get(req.url ?? '') ?? 0) + 1);
    const file = FILES[(req.url ?? '').split('?')[0]!];
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': file[0] }).end(file[1]);
  });
  await new Promise<void>((resolve) => files.listen(0, '127.0.0.1', resolve));
  filesUrl = `http://127.0.0.1:${(files.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => files.close(() => resolve())));

for (const adapter of adapters) {
  describe(`subscribed calendars (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let admin: string;
    let token: string;
    beforeEach(async () => {
      org = `org-${crypto.randomUUID()}`;
      admin = `a-${crypto.randomUUID()}`;
      token = await setRole(h, admin, org, 'admin');
    });

    /** A subscription to `file` of the files served here, made by the Admin's device and synced. */
    async function subscribe(file: string, url = `${filesUrl}${file}?${org}`) {
      const d = await device(h, org, admin, 'admin');
      await d.client.mutate('createCalendarSubscription', { id: 's1', name: 'Helgdagar', url, color: 4, at: 1 });
      await d.client.sync();
      await d.client.close();
    }
    const refresh = (session = token) => api<{ fetched?: number; error?: string }>(h, 'POST', '/api/calendar-subscriptions/refresh', { token: session, body: { id: 's1' } });
    const stored = async () => {
      const t = (await serverDump(h, org, admin)).tables;
      return { events: t.subscribed_events.map((e) => e.title), subscription: t.calendar_subscriptions[0] };
    };

    it("fetches an Admin's subscription at once and writes its events", async () => {
      await subscribe('/holidays.ics');

      const r = await refresh();

      const s = await stored();
      expect([r.status, r.body.fetched, s.events, s.subscription?.error]).toEqual([200, 1, ['Juldagen'], null]);
    });

    it('names a page that is not a calendar on the subscription', async () => {
      await subscribe('/page.html');

      await refresh();

      expect((await stored()).subscription?.error).toBe('not-a-calendar');
    });

    it('names an address the server will not fetch, on a private network, as refused', async () => {
      await subscribe('', 'https://192.168.1.1/helgdagar.ics');

      await refresh();

      expect((await stored()).subscription?.error).toBe('refused');
    });

    it('refuses to fetch for a member who is not an Admin', async () => {
      await subscribe('/holidays.ics');
      const member = await setRole(h, `u-${crypto.randomUUID()}`, org, 'user');

      const r = await refresh(member);

      expect(r.status).toBe(403);
    });

    it('fetches a subscription that is due on its hourly work, and not again within the day', async () => {
      await subscribe('/holidays.ics');

      await h.hour!();
      await h.hour!();

      expect([(await stored()).events, asked.get(`/holidays.ics?${org}`)]).toEqual([['Juldagen'], 1]);
    });
  });
}

// What one fetch gave, as the subscription names it, apart from any server: the fetch and the reading stood in for.
describe('a subscription fetch, read', () => {
  const due = { id: 's1', url: 'https://example.org/helgdagar.ics' };
  const day = { today: '2026-12-13', zone: 'Europe/Stockholm' };
  const noLog = () => undefined;
  const failing = (code: string) => () => Promise.reject(new MutationError(code));
  const answering = () => Promise.resolve(new TextEncoder().encode(HOLIDAYS));

  it('names a name that gives no address now unreachable, to be tried again, not refused', async () => {
    const read = await fetchedAndRead(failing('unresolved'), 'org-1', due, day, noLog);

    expect(read).toEqual({ error: 'unreachable' });
  });

  it('names a calendar larger than the server takes too-large', async () => {
    const read = await fetchedAndRead(failing('too-large'), 'org-1', due, day, noLog);

    expect(read).toEqual({ error: 'too-large' });
  });

  it('names a fault in reading a calendar unreadable, not no calendar', async () => {
    const broken = () => {
      throw new TypeError('a fault');
    };

    const read = await fetchedAndRead(answering, 'org-1', due, day, noLog, broken);

    expect(read).toEqual({ error: 'unreadable' });
  });

  it.each([
    ['d2f1c3b4-0000-4000-8000-000000000001', 'd2f1c3b4-0000-4000-8000-000000000001'],
    ['Markus kalender', 'other'],
  ])('logs a fault in reading a calendar, with whose it is and its id only when that is a random one: %s', async (id, said) => {
    const logged: Record<string, unknown>[] = [];
    const broken = () => {
      throw new TypeError('a fault');
    };

    await fetchedAndRead(answering, 'org-1', { ...due, id }, day, (e) => logged.push(e), broken);

    expect(logged).toEqual([{ event: 'subscription-unreadable', orgId: 'org-1', subscriptionId: said, error: 'TypeError', code: 'other', at: expect.any(Array) as string[] }]);
  });
});
