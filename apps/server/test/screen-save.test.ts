// A TV at /display saved as one of the organisation's devices by the four digits it shows (spec 04 §7b, LIVE-R70,
// LIVE-A65): the Admin types the code under Lägg till enhet, the Admin's client makes the output, and the TV is told
// the output's code once the server holds it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SCREEN_PAIRING_MS } from '@gp/core';
import { api, device, setRole, startAdapter, type AdapterName, type Device, type Harness } from './harness.ts';
import { migrateGlobal } from '../src/global/index.ts';
import { Viewer } from './output-viewer.ts';
import { ScreenRegistry } from '../src/screens.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',') as AdapterName[];

type Start = { id: string; pin?: string; paired?: true; saving?: true; saved?: string; error?: string };

describe.each(adapters)('%s adapter: a screen saved by its code', (adapterName) => {
  let h: Harness;
  let org: string;
  let admin: Device;
  const tv = (body: object = {}) => api<Start>(h, 'POST', '/api/screen', { body });
  const save = (pin: string, code: string, user = 'anna') => api<{ ok?: true; error?: string }>(h, 'POST', '/api/live/screens/save', { user, org, body: { pin, code } });

  beforeAll(async () => {
    h = await startAdapter(adapterName);
  }, 60_000);
  afterAll(async () => {
    await admin?.client.close();
    await h?.close();
  });
  beforeEach(async () => {
    await admin?.client.close();
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    admin = await device(h, org, 'anna', 'admin');
  });

  it('tells the TV it is being saved until the output is pushed, then its code (LIVE-A65)', async () => {
    const first = await tv();
    expect(await save(first.body.pin!, 'fyajenk')).toEqual({ status: 200, body: { ok: true } });
    const waiting = await tv({ id: first.body.id });

    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Foajén', code: 'fyajenk', kind: 'screen' });
    await admin.client.sync();
    const told = await tv({ id: first.body.id });

    expect([waiting.body, told.body]).toEqual([
      { id: first.body.id, saving: true },
      { id: first.body.id, saved: 'fyajenk' },
    ]);
  });

  it('tells the TV its code again when it asks again, as an answer it never got is asked for anew', async () => {
    const first = await tv();
    await save(first.body.pin!, 'fyajenm');
    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Foajén', code: 'fyajenm', kind: 'screen' });
    await admin.client.sync();
    await tv({ id: first.body.id });

    const again = await tv({ id: first.body.id });

    expect(again.body).toEqual({ id: first.body.id, saved: 'fyajenm' });
  });

  it('lets the TV go with a new code when Lägg till enhet is closed before the device is named', async () => {
    const first = await tv();
    await save(first.body.pin!, 'fyajenp');

    const cancelled = await api(h, 'POST', '/api/live/screens/save/cancel', { user: 'anna', org, body: { code: 'fyajenp' } });
    const after = await tv({ id: first.body.id });

    expect(cancelled.status).toBe(200);
    expect(after.body.pin).toMatch(/^\d{6}$/);
  });

  it('keeps the TV held when the output was made before the cancel came', async () => {
    const first = await tv();
    await save(first.body.pin!, 'fyajenq');
    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Foajén', code: 'fyajenq', kind: 'screen' });
    await admin.client.sync();

    await api(h, 'POST', '/api/live/screens/save/cancel', { user: 'anna', org, body: { code: 'fyajenq' } });
    const after = await tv({ id: first.body.id });

    expect(after.body).toEqual({ id: first.body.id, saved: 'fyajenq' });
  });

  it('does not tell the TV a code that another organisation holds', async () => {
    const first = await tv();
    await save(first.body.pin!, 'fyajenp');
    const other = `org-${crypto.randomUUID()}`;
    await setRole(h, 'bo', other, 'admin');
    const bo = await device(h, other, 'bo', 'admin');
    await bo.client.mutate('createDisplay', { id: 'D1', name: 'Annan', code: 'fyajenp', kind: 'screen' });
    await bo.client.sync();
    await bo.client.close();

    const told = await tv({ id: first.body.id });

    expect(told.body).toEqual({ id: first.body.id, saving: true });
  });

  it("tells a saved screen's page its new name when it is renamed", async () => {
    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Foajén', code: 'fyajenv', kind: 'screen' });
    await admin.client.sync();
    const screen = await Viewer.open(h, 'fyajenv', undefined, 'display');
    await screen.next((e) => e.type === 'meta');

    await admin.client.mutate('renameDisplay', { id: 'D1', name: 'Kyrkkaffet' });
    await admin.client.sync();
    const told = await screen.next((e) => e.type === 'meta' && e.outputName === 'Kyrkkaffet');
    screen.close();

    expect(told).toMatchObject({ type: 'meta', outputName: 'Kyrkkaffet' });
  });

  it('refuses a wrong code, and a code already used', async () => {
    const first = await tv();
    await save(first.body.pin!, 'fyajenq');

    const wrong = await save(first.body.pin === '100000' ? '100001' : '100000', 'fyajenr');
    const used = await save(first.body.pin!, 'fyajens');

    expect([wrong, used]).toEqual([
      { status: 400, body: { error: 'pin-invalid' } },
      { status: 400, body: { error: 'pin-invalid' } },
    ]);
  });

  it('refuses a member who may not manage outputs', async () => {
    const first = await tv();
    await setRole(h, 'cia', org, 'user');

    const refused = await save(first.body.pin!, 'fyajent', 'cia');

    expect(refused).toEqual({ status: 403, body: { error: 'forbidden' } });
  });
});

describe('a saved screen whose output never comes', () => {
  it('gets a new code once SCREEN_PAIRING_MS have passed', async () => {
    const { nodeGlobalSql, openSqlite } = await import('@gp/server/node');
    const clock = { now: 1_000_000 };
    const sql = nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'));
    await migrateGlobal(sql);
    const screens = new ScreenRegistry(sql, () => clock.now);
    const first = await screens.start(null, '192.0.2');
    if (typeof first === 'string' || !('pin' in first.screen)) throw new Error('no code');
    await screens.savePin(first.screen.pin, 'org-a', 'fyajenu');
    clock.now += SCREEN_PAIRING_MS + 1;

    const next = await screens.start(first.screen.id, '192.0.2');

    expect(typeof next !== 'string' && next.screen).toMatchObject({ id: first.screen.id, pin: expect.stringMatching(/^\d{6}$/) });
  });
});
