// Calendar feeds (docs/planning.md, "Calendar feeds"): a member's own links and the church's public one, made over the
// API and fetched with no session, against every server adapter.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CalendarFeedCreated, CalendarFeedRow, PublicCalendar } from '@gp/core';
import { api, device, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

for (const adapter of adapters) {
  describe(`calendar feeds (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let admin: { id: string; token: string };
    let member: { id: string; token: string };
    beforeEach(async () => {
      org = `org-${crypto.randomUUID()}`;
      const a = `a-${crypto.randomUUID()}`;
      const m = `m-${crypto.randomUUID()}`;
      admin = { id: a, token: await setRole(h, a, org, 'admin') };
      member = { id: m, token: await setRole(h, m, org, 'user') };
    });

    /** The admin's device makes Gudstjänst (Publik, the member preaching) and Styrelsemöte (Intern) on 2099-12-06. */
    async function seed() {
      const d = await device(h, org, admin.id, 'admin');
      await d.client.mutate('createEvent', { id: 'E1', title: 'Gudstjänst', date: '2099-12-06', time: '11:00', visibility: 'shown', at: 1 });
      await d.client.mutate('addEventField', { id: 'F1', eventId: 'E1', name: 'Predikan', entries: [{ person: member.id, name: 'Maria' }] });
      await d.client.mutate('createEvent', { id: 'E2', title: 'Styrelsemöte', date: '2099-12-06', time: '19:00', at: 1 });
      await d.client.sync();
      await d.client.close();
    }

    const newFeed = (token: string, scope: 'all' | 'mine') => api<CalendarFeedCreated>(h, 'POST', '/api/auth/calendar-feeds', { token, body: { name: 'Telefonen', scope } });
    /** A feed fetched as a calendar app fetches it: no session. */
    async function fetchPath(path: string) {
      const res = await fetch(`${h.url}${path}`);
      return { status: res.status, type: res.headers.get('content-type'), text: await res.text() };
    }
    const fetchFeed = (secret: string) => fetchPath(`/api/calendar/${secret}.ics`);
    /** The admin turns the public link on (`replace`: a new address); its path. */
    const turnOn = async (replace = false) => (await api<PublicCalendar>(h, 'PUT', '/api/org/public-calendar', { token: admin.token, body: { on: true, replace } })).body.path!;
    const titles = (ics: string) => [...ics.matchAll(/^SUMMARY:(.*)$/gm)].map((m) => m[1]!.trim());

    it("gives a member's link to all the church's events as iCal", async () => {
      await seed();
      const { secret } = (await newFeed(member.token, 'all')).body;

      const feed = await fetchFeed(secret);

      expect([feed.status, feed.type, titles(feed.text)]).toEqual([200, 'text/calendar; charset=utf-8', ['Gudstjänst', 'Styrelsemöte']]);
    });

    it("gives a member's link to their own events only those where they take part", async () => {
      await seed();
      const { secret } = (await newFeed(member.token, 'mine')).body;

      const feed = await fetchFeed(secret);

      expect(titles(feed.text)).toEqual(['Gudstjänst']);
    });

    it("links each event of a member's feed to its page in the app", async () => {
      await seed();
      const { secret } = (await newFeed(member.token, 'mine')).body;

      const feed = await fetchFeed(secret);

      expect(feed.text).toContain(`URL:${h.url}/calendar/E1\r\n`);
    });

    it('lists a member their links without their secrets', async () => {
      await newFeed(member.token, 'mine');

      const list = await api<CalendarFeedRow[]>(h, 'GET', '/api/auth/calendar-feeds', { token: member.token });

      expect(list.body).toEqual([expect.objectContaining({ name: 'Telefonen', scope: 'mine', lastUsedAt: null })]);
      expect(JSON.stringify(list.body)).not.toContain('gpcal_');
    });

    it('answers a deleted link 404', async () => {
      const { secret, feed } = (await newFeed(member.token, 'all')).body;

      await api(h, 'DELETE', `/api/auth/calendar-feeds/${feed.id}`, { token: member.token });

      expect((await fetchFeed(secret)).status).toBe(404);
    });

    it('lets no one delete a link of someone else', async () => {
      const { feed } = (await newFeed(member.token, 'all')).body;

      const r = await api(h, 'DELETE', `/api/auth/calendar-feeds/${feed.id}`, { token: admin.token });

      expect(r.status).toBe(404);
    });

    it("answers the link of someone no longer a member 404", async () => {
      const { secret } = (await newFeed(member.token, 'all')).body;

      await api(h, 'DELETE', `/api/users/${member.id}`, { token: admin.token });

      expect((await fetchFeed(secret)).status).toBe(404);
    });

    it('refuses an eleventh link', async () => {
      for (let i = 0; i < 10; i++) await newFeed(member.token, 'all');

      const r = await newFeed(member.token, 'all');

      expect([r.status, r.body]).toEqual([409, { error: 'limit' }]);
    });

    it('answers a secret it does not know 404', async () => {
      const feed = await fetchFeed(`gpcal_${'A'.repeat(43)}`);

      expect(feed.status).toBe(404);
    });

    it('has the public link off until an Admin turns it on', async () => {
      const r = await api<PublicCalendar>(h, 'GET', '/api/org/public-calendar', { token: admin.token });

      expect(r.body).toEqual({ path: null, calendars: null });
    });

    it('gives the public link only the events that are Publik', async () => {
      await seed();
      const path = await turnOn();

      const feed = await fetchPath(path);

      expect([feed.status, feed.type, titles(feed.text)]).toEqual([200, 'text/calendar; charset=utf-8', ['Gudstjänst']]);
    });

    it('gives the public link a short address under /cal/, the secret last', async () => {
      const path = await turnOn();

      expect(path).toMatch(/^\/cal\/([a-z0-9-]+-)?[A-Za-z0-9]{16}\.ics$/);
    });

    it('finds the public link by its secret whatever name stands before it, so a church renamed keeps its address', async () => {
      const secret = (await turnOn()).slice(-20, -4);

      const feeds = [await fetchPath(`/cal/old-name-${secret}.ics`), await fetchPath(`/cal/${secret}.ics`)];

      expect(feeds.map((f) => f.status)).toEqual([200, 200]);
    });

    it("does not take a member's secret at the public address", async () => {
      await seed();
      const { secret } = (await newFeed(member.token, 'all')).body;

      const feed = await fetchPath(`/cal/${secret}.ics`);

      expect(feed.status).toBe(404);
    });

    it('shows the public no one who takes part', async () => {
      await seed();
      const path = await turnOn();

      const feed = await fetchPath(path);

      expect(feed.text).not.toContain('Maria');
    });

    it('keeps the public link when it is turned on again', async () => {
      const first = await turnOn();

      const again = await turnOn();

      expect(again).toBe(first);
    });

    it('answers the old public address 404 once it is replaced', async () => {
      const old = await turnOn();

      const now = await turnOn(true);

      expect([now === old, (await fetchPath(old)).status, (await fetchPath(now)).status]).toEqual([false, 404, 200]);
    });

    it('answers the public link 404 once it is turned off', async () => {
      const path = await turnOn();

      await api(h, 'PUT', '/api/org/public-calendar', { token: admin.token, body: { on: false } });

      expect((await fetchPath(path)).status).toBe(404);
    });

    it('lets no member who is not an Admin turn the public link on', async () => {
      const r = await api(h, 'PUT', '/api/org/public-calendar', { token: member.token, body: { on: true } });

      expect(r.status).toBe(403);
    });

    /** The admin's device makes the calendar Barn och unga (C1) and Tonår in it, Publik, on 2099-12-09, beside seed()'s. */
    async function seedCalendars() {
      await seed();
      const d = await device(h, org, admin.id, 'admin');
      await d.client.mutate('createCalendar', { id: 'C1', name: 'Barn och unga', color: 1, at: 1 });
      await d.client.mutate('createEvent', { id: 'E3', title: 'Tonår', date: '2099-12-09', time: '18:00', visibility: 'shown', calendarId: 'C1', at: 1 });
      await d.client.sync();
      await d.client.close();
    }

    it("gives a member's link only the events in the calendars it names (docs/calendars.md)", async () => {
      await seedCalendars();
      const { secret } = (await api<CalendarFeedCreated>(h, 'POST', '/api/auth/calendar-feeds', { token: member.token, body: { name: 'Barn', scope: 'all', calendars: ['C1'] } })).body;

      const feed = await fetchFeed(secret);

      expect(titles(feed.text)).toEqual(['Tonår']);
    });

    it('lists a link holding every calendar with none named', async () => {
      await newFeed(member.token, 'all');

      const list = await api<CalendarFeedRow[]>(h, 'GET', '/api/auth/calendar-feeds', { token: member.token });

      expect(list.body.map((f) => f.calendars)).toEqual([null]);
    });

    it("changes a link's name, events and calendars, its address kept", async () => {
      await seedCalendars();
      const { secret, feed } = (await newFeed(member.token, 'mine')).body;

      const r = await api<CalendarFeedRow>(h, 'PATCH', `/api/auth/calendar-feeds/${feed.id}`, { token: member.token, body: { name: 'Barn', scope: 'all', calendars: ['C1'] } });

      expect([r.body.name, r.body.scope, r.body.calendars, titles((await fetchFeed(secret)).text)]).toEqual(['Barn', 'all', ['C1'], ['Tonår']]);
    });

    it('lets no one change a link of someone else', async () => {
      const { feed } = (await newFeed(member.token, 'all')).body;

      const r = await api(h, 'PATCH', `/api/auth/calendar-feeds/${feed.id}`, { token: admin.token, body: { name: 'Min nu' } });

      expect(r.status).toBe(404);
    });

    it('gives the public link only the public events of the calendars an Admin chooses', async () => {
      await seedCalendars();
      const path = await turnOn();

      const r = await api<PublicCalendar>(h, 'PUT', '/api/org/public-calendar', { token: admin.token, body: { on: true, calendars: ['C1'] } });

      expect([r.body.path, r.body.calendars, titles((await fetchPath(path)).text)]).toEqual([path, ['C1'], ['Tonår']]);
    });

    // Only the Worker has the Workers Rate Limiting binding (docs/cloudflare.md, "Floods").
    it.runIf(adapter === 'workers')('answers 429 once one address fetched the same feed more than 30 times in a minute', async () => {
      const path = await turnOn();
      for (let i = 0; i < 30; i++) expect((await fetchPath(path)).status).toBe(200);

      const flooded = await fetchPath(path);

      expect(flooded.status).toBe(429);
    });
  });
}
