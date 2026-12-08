// Importera från kalender's fetch (docs/planning.md, "Import from a calendar"): the server reads a calendar's address
// for a signed-in member, by the checks MCP's pictures are fetched by, against every server adapter.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const CALENDAR = 'BEGIN:VCALENDAR\r\nX-WR-CALNAME:Kyrkan\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20991213T100000Z\r\nSUMMARY:Gudstjänst\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const FILES: Record<string, [string, string]> = {
  '/kyrkan.ics': ['text/calendar', CALENDAR],
  '/page.html': ['text/html', '<html><body>Inte en kalender</body></html>'],
};

let files: Server;
let filesUrl: string;
beforeAll(async () => {
  files = createServer((req, res) => {
    const file = FILES[req.url ?? ''];
    if (!file) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': file[0] }).end(file[1]);
  });
  await new Promise<void>((resolve) => files.listen(0, '127.0.0.1', resolve));
  filesUrl = `http://127.0.0.1:${(files.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => files.close(() => resolve())));

for (const adapter of adapters) {
  describe(`Importera från kalender (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let token: string;
    beforeEach(async () => {
      token = await setRole(h, `u-${crypto.randomUUID()}`, `org-${crypto.randomUUID()}`, 'user');
    });
    const fetchCalendar = (url: string, session: string | null = token) => api<{ text?: string; error?: string }>(h, 'POST', '/api/calendar-import', { token: session ?? undefined, body: { url } });

    it("gives a member a calendar's text from its address", async () => {
      const r = await fetchCalendar(`${filesUrl}/kyrkan.ics`);

      expect([r.status, r.body.text]).toEqual([200, CALENDAR]);
    });

    it('refuses an address on a private network', async () => {
      const r = await fetchCalendar('https://192.168.1.1/kyrkan.ics');

      expect([r.status, r.body.error]).toEqual([422, 'invalid-url']);
    });

    it('refuses a page that is not a calendar', async () => {
      const r = await fetchCalendar(`${filesUrl}/page.html`);

      expect([r.status, r.body.error]).toEqual([422, 'not-a-calendar']);
    });

    it('refuses a caller who is not signed in', async () => {
      const r = await fetchCalendar(`${filesUrl}/kyrkan.ics`, null);

      expect(r.status).toBe(401);
    });
  });
}
