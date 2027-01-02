// MCP's tools for the calendar (docs/mcp.md): an assistant reads the events, makes one and changes what the event's
// page changes, as the key's maker, against every server adapter.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { McpKeyCreated, Role } from '@gp/core';
import { api, device, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

type Rpc = { jsonrpc: '2.0'; id: number; result?: { content: { text: string }[]; isError?: boolean } };
type Field = { id: string; name: string; entries: unknown[] };
type Event = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  place: string | null;
  where: string | null;
  rooms: { id: string; name: string }[];
  fields: Field[];
  roomClashes: { room: string; eventId: string }[];
  presentation: { id: string; name: string } | null;
  renter?: string | null;
};

for (const adapter of adapters) {
  describe(`MCP: the calendar (${adapter})`, () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startAdapter(adapter);
    }, 60_000);
    afterAll(async () => {
      await h?.close();
    });

    let org: string;
    let su: { id: string; token: string };
    beforeEach(async () => {
      org = `org-${crypto.randomUUID()}`;
      const id = `su-${crypto.randomUUID()}`;
      su = { id, token: await setRole(h, id, org, 'superAdmin') };
    });

    /** A key of a new member of `org` with `role`, MCP turned on for them. */
    async function keyOf(role: Role) {
      const userId = `u-${crypto.randomUUID()}`;
      const session = await setRole(h, userId, org, role);
      expect((await api(h, 'PUT', `/api/users/${userId}/mcp`, { token: su.token, body: { enabled: true } })).status).toBe(200);
      return (await api<McpKeyCreated>(h, 'POST', '/api/auth/mcp-keys', { token: session, body: { name: 'Claude' } })).body.secret;
    }
    let rpcId = 0;
    async function call<T = Record<string, unknown>>(key: string, name: string, args: unknown = {}) {
      const r = await api<Rpc>(h, 'POST', '/api/mcp', { token: key, body: { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } } });
      expect(r.status).toBe(200);
      return { value: JSON.parse(r.body.result!.content[0]!.text) as T, isError: !!r.body.result!.isError };
    }

    /**
     * The Superadmin's device makes the rooms Kyrksalen (K) and Lillsalen (L), the event template Gudstjänst (T) with
     * the field Predikant and the room K, and the event E on 2099-12-06 11:00–12:00 in K; `mutations` run after.
     */
    async function seed(...mutations: [string, object][]) {
      const d = await device(h, org, su.id, 'superAdmin');
      await d.client.mutate('createRoom', { id: 'K', name: 'Kyrksalen', at: 1 });
      await d.client.mutate('createRoom', { id: 'L', name: 'Lillsalen', at: 1 });
      await d.client.mutate('createEvent', { id: 'T', title: 'Gudstjänst', date: null, isTemplate: true, time: '11:00', endTime: '12:00', at: 1 });
      await d.client.mutate('addEventField', { id: 'TF', eventId: 'T', name: 'Predikant' });
      await d.client.mutate('setEventRooms', { eventId: 'T', roomIds: ['K'], at: 1 });
      await d.client.mutate('createEvent', { id: 'E', title: 'Konsert', date: '2099-12-06', time: '11:00', endTime: '12:00', at: 1 });
      await d.client.mutate('setEventRooms', { eventId: 'E', roomIds: ['K'], at: 1 });
      for (const [name, args] of mutations) await d.client.mutate(name as 'createEvent', args as never);
      await d.client.sync();
      await d.client.close();
    }

    // ------------------------------------------------------------ reading

    it('list_events lists the coming events and leaves the past out', async () => {
      const key = await keyOf('user');
      await seed(['createEvent', { id: 'OLD', title: 'Förr', date: '2000-01-02', at: 1 }]);

      const r = await call<Event[]>(key, 'list_events');

      expect(r.value.map((e) => e.id)).toEqual(['E']);
    });

    it("list_events with a query keeps the events whose fields hold it", async () => {
      const key = await keyOf('user');
      await seed(
        ['createEvent', { id: 'E2', title: 'Gudstjänst', date: '2099-12-13', at: 1 }],
        ['addEventField', { id: 'F2', eventId: 'E2', name: 'Predikant', entries: [{ text: 'Maria Lind' }] }],
      );

      const r = await call<Event[]>(key, 'list_events', { query: 'maria' });

      expect(r.value.map((e) => e.id)).toEqual(['E2']);
    });

    it('get_event names another event that takes its room at the same time', async () => {
      const key = await keyOf('user');
      await seed(['createEvent', { id: 'E2', title: 'Kör', date: '2099-12-06', time: '11:30', at: 1 }], ['setEventRooms', { eventId: 'E2', roomIds: ['K'], at: 1 }]);

      const r = await call<Event>(key, 'get_event', { eventId: 'E' });

      expect(r.value.roomClashes).toMatchObject([{ room: 'Kyrksalen', eventId: 'E2' }]);
    });

    it('get_event does not reach an event template', async () => {
      const key = await keyOf('admin');
      await seed();

      const r = await call(key, 'get_event', { eventId: 'T' });

      expect(r).toEqual({ value: { error: 'not-found', detail: 'no such event' }, isError: true });
    });

    // ------------------------------------------------------------ making one

    it("an event made with rooms reaches a member's device with them", async () => {
      const key = await keyOf('user');
      await seed();
      const made = await call<{ eventId: string }>(key, 'create_event', { title: 'Församlingsmöte', date: '2099-12-20', time: '18:00', roomIds: ['L'] });
      const d = await device(h, org, su.id, 'superAdmin');

      await d.client.pull();

      const dump = await d.client.dump();
      expect([dump.events.find((e) => e.id === made.value.eventId)?.title, dump.event_rooms.filter((r) => r.event_id === made.value.eventId).map((r) => r.room_id)]).toEqual([
        'Församlingsmöte',
        ['L'],
      ]);
      await d.client.close();
    });

    it("an event made from a template has the template's fields and rooms", async () => {
      const key = await keyOf('user');
      await seed();

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Gudstjänst', date: '2099-12-20', templateId: 'T' });

      expect([made.value.event.fields.map((f) => f.name), made.value.event.where, made.value.event.time]).toEqual([['Predikant'], 'Kyrksalen', '11:00']);
    });

    it("an event made from a template with a start of its own keeps the template's length", async () => {
      const key = await keyOf('user');
      await seed();

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Kvällsgudstjänst', date: '2099-12-20', templateId: 'T', time: '18:00' });

      expect([made.value.event.time, made.value.event.endTime]).toEqual(['18:00', '19:00']);
    });

    it('create_event gives an end after midnight the day after, as Ny händelse does', async () => {
      const key = await keyOf('user');

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Nattvaka', date: '2099-12-20', time: '23:30', endTime: '00:30' });

      expect([made.value.event.endDate, made.value.event.endTime]).toEqual(['2099-12-21', '00:30']);
    });

    it("an event made from a template with a late start of its own keeps the template's length past midnight", async () => {
      const key = await keyOf('user');
      await seed();

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Nattgudstjänst', date: '2099-12-20', templateId: 'T', time: '23:30' });

      expect([made.value.event.endDate, made.value.event.endTime]).toEqual(['2099-12-21', '00:30']);
    });

    it("an event made from a template of a long night ends the day after", async () => {
      const key = await keyOf('user');
      await seed(['updateEvent', { id: 'T', time: '18:00', endTime: '09:00', at: 2 }]);

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Övernattning', date: '2099-12-20', templateId: 'T' });

      expect([made.value.event.time, made.value.event.endDate, made.value.event.endTime]).toEqual(['18:00', '2099-12-21', '09:00']);
    });

    it('create_event refuses an end almost a day after the start without its date', async () => {
      const key = await keyOf('user');

      const r = await call<{ error: string }>(key, 'create_event', { title: 'Möte', date: '2099-12-20', time: '11:00', endTime: '10:00' });

      expect([r.isError, r.value.error]).toEqual([true, 'invalid-args']);
    });

    it("an event made from a template with a weekday and no date takes the weekday's next date", async () => {
      const key = await keyOf('user');
      await seed(['updateEvent', { id: 'T', weekday: 3, at: 2 }]);

      const made = await call<{ event: Event }>(key, 'create_event', { title: 'Gudstjänst', templateId: 'T' });

      const days = (Date.parse(made.value.event.date) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000;
      expect([new Date(made.value.event.date).getUTCDay(), days >= -1 && days <= 7]).toEqual([3, true]);
    });

    it('create_event refuses an event without a date from a template without a weekday', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ error: string }>(key, 'create_event', { title: 'Gudstjänst', templateId: 'T' });

      expect([r.isError, r.value.error]).toEqual([true, 'invalid-args']);
    });

    it('create_event refuses a room that is not there, rather than leaving it out', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ error: string }>(key, 'create_event', { title: 'Möte', date: '2099-12-20', roomIds: ['X'] });

      expect([r.isError, r.value.error]).toEqual([true, 'not-found']);
    });

    it('create_event puts the event in the calendar named, which list_events keeps (docs/calendars.md)', async () => {
      const key = await keyOf('user');
      await seed(['createCalendar', { id: 'C', name: 'Barn och unga', color: 1, at: 1 }]);

      const made = await call<{ eventId: string }>(key, 'create_event', { title: 'Tonår', date: '2099-12-09', calendarId: 'C' });
      const r = await call<Event[]>(key, 'list_events', { calendarIds: ['C'] });

      expect(r.value.map((e) => e.id)).toEqual([made.value.eventId]);
    });

    it("list_events keeps, for a removed calendar's id, the events in the one it went to", async () => {
      const key = await keyOf('user');
      await seed(['createCalendar', { id: 'C', name: 'Barn och unga', color: 1, at: 1 }], ['deleteCalendar', { id: 'calendar', moveTo: 'C', at: 2 }]);
      const made = await call<{ eventId: string }>(key, 'create_event', { title: 'Tonår', date: '2099-12-09' });

      const r = await call<Event[]>(key, 'list_events', { calendarIds: ['calendar'] });

      expect(r.value.map((e) => e.id)).toContain(made.value.eventId);
    });

    it('list_calendars lists the calendars, the one every church starts with first', async () => {
      const key = await keyOf('user');
      await seed(['createCalendar', { id: 'C', name: 'Barn och unga', color: 1, at: 1 }]);

      const r = await call<{ name: string; events: number }[]>(key, 'list_calendars');

      expect(r.value).toEqual([expect.objectContaining({ name: 'Kalender', events: 1 }), expect.objectContaining({ name: 'Barn och unga', events: 0 })]);
    });

    it('update_event refuses a calendar that is not there, rather than passing over it', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ error: string }>(key, 'update_event', { eventId: 'E', calendarId: 'X' });

      expect([r.isError, r.value.error]).toEqual([true, 'not-found']);
    });

    // ------------------------------------------------------------ changing one

    it('update_event moves the end with a start moved, as the app does', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ event: Event }>(key, 'update_event', { eventId: 'E', time: '15:00' });

      expect([r.value.event.time, r.value.event.endTime]).toEqual(['15:00', '16:00']);
    });

    it('update_event moves the end past midnight to the day after', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ event: Event }>(key, 'update_event', { eventId: 'E', time: '23:30' });

      expect([r.value.event.endDate, r.value.event.endTime]).toEqual(['2099-12-07', '00:30']);
    });

    it('update_event refuses an end before the start, and the event keeps its times', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ error: string }>(key, 'update_event', { eventId: 'E', endTime: '10:00' });
      const e = await call<Event>(key, 'get_event', { eventId: 'E' });

      expect([r.isError, r.value.error, e.value.endTime]).toEqual([true, 'invalid-args', '12:00']);
    });

    it('update_event clears a field given as null and keeps the others', async () => {
      const key = await keyOf('user');
      await seed(['updateEvent', { id: 'E', place: 'Parken', at: 1 }]);

      const r = await call<{ event: Event }>(key, 'update_event', { eventId: 'E', place: null });

      expect([r.value.event.place, r.value.event.title]).toEqual([null, 'Konsert']);
    });

    it('set_event_rooms sets every room the event takes', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ event: Event }>(key, 'set_event_rooms', { eventId: 'E', roomIds: ['L'] });

      expect(r.value.event.rooms.map((x) => x.id)).toEqual(['L']);
    });

    it('add_event_field adds a field with who is in it', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ event: Event }>(key, 'add_event_field', { eventId: 'E', name: 'Ljud', entries: [{ text: 'Per' }] });

      expect(r.value.event.fields).toMatchObject([{ name: 'Ljud', entries: [{ text: 'Per' }] }]);
    });

    it('update_event_field writes who is in the field', async () => {
      const key = await keyOf('user');
      await seed(['addEventField', { id: 'F', eventId: 'E', name: 'Ljud' }]);

      const r = await call<{ event: Event }>(key, 'update_event_field', { fieldId: 'F', entries: [{ text: 'Per' }, { text: 'Ola' }] });

      expect(r.value.event.fields[0]!.entries).toEqual([{ text: 'Per' }, { text: 'Ola' }]);
    });

    it('remove_event_field removes the field', async () => {
      const key = await keyOf('user');
      await seed(['addEventField', { id: 'F', eventId: 'E', name: 'Ljud' }]);

      const r = await call<{ event: Event }>(key, 'remove_event_field', { fieldId: 'F' });

      expect(r.value.event.fields).toEqual([]);
    });

    it('create_presentation_for_event links a presentation named for the event, on its day', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ event: Event }>(key, 'create_presentation_for_event', { eventId: 'E' });
      const p = await call<{ name: string; eventDate: string }>(key, 'get_presentation', { presentationId: r.value.event.presentation!.id });

      expect([p.value.name, p.value.eventDate]).toEqual(['Konsert', '2099-12-06']);
    });

    it('create_presentation_for_event refuses a presentation template that is not there, rather than making an empty one', async () => {
      const key = await keyOf('user');
      await seed();

      const r = await call<{ error: string }>(key, 'create_presentation_for_event', { eventId: 'E', templateId: 'NOPE' });

      expect([r.isError, r.value.error]).toEqual([true, 'not-found']);
    });

    it('trash_event moves the event to the trash, where the tools no longer find it', async () => {
      const key = await keyOf('user');
      await seed();

      await call(key, 'trash_event', { eventId: 'E' });

      expect((await call(key, 'get_event', { eventId: 'E' })).isError).toBe(true);
    });

    // ------------------------------------------------------------ rentals

    it("an Admin's key makes an event a rental while Uthyrning is on", async () => {
      const key = await keyOf('admin');
      await seed(['setRentals', { on: true }]);

      const r = await call<{ event: Event }>(key, 'set_event_rental', { eventId: 'E', renter: 'Kören Cantus' });

      expect(r.value.event.renter).toBe('Kören Cantus');
    });

    it("a member's key may not make an event a rental", async () => {
      const key = await keyOf('user');
      await seed(['setRentals', { on: true }]);

      const r = await call<{ error: string }>(key, 'set_event_rental', { eventId: 'E', renter: 'Kören Cantus' });

      expect([r.isError, r.value.error]).toEqual([true, 'forbidden']);
    });

    it('a rental is not changed by a member, as in the app', async () => {
      const key = await keyOf('user');
      await seed(['setRentals', { on: true }], ['setEventRental', { id: 'E', renter: 'Kören Cantus', at: 1 }]);

      const r = await call<{ error: string }>(key, 'update_event', { eventId: 'E', title: 'Annat' });

      expect([r.isError, r.value.error]).toEqual([true, 'forbidden']);
    });

    it('a renter is not shown while Uthyrning is off', async () => {
      const key = await keyOf('admin');
      await seed();

      const r = await call<Event>(key, 'get_event', { eventId: 'E' });

      expect(r.value).not.toHaveProperty('renter');
    });
  });
}
