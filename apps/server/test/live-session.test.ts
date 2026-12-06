// A live socket whose session no longer holds is closed though it sends nothing (live-session.ts, the security review
// 2026-12-05): checked again every interval, and at once when its user is signed out, removed or given another role.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

/** The close code `w` gets from now on. */
const closeOf = (w: Window) => new Promise<number>((resolve) => w.ws.addEventListener('close', (e) => resolve(e.code)));

describe.each(adapters)('%s adapter: a quiet live socket, checked every interval', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName, { liveSessionCheckMs: 300 });
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('is closed without sending anything once its membership is gone', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'bo', org, 'user');
    const phone = await Window.open(h, org, 'bo');
    const closed = closeOf(phone);

    await api(h, 'POST', '/api/debug/membership', { body: { userId: 'bo', orgId: org, role: null } });

    expect(await closed).toBe(4401);
  });

  it('stays open while its session holds', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'bo', org, 'user');
    const phone = await Window.open(h, org, 'bo');

    await new Promise((r) => setTimeout(r, 1000)); // three intervals: the checks must have run

    expect(phone.ws.readyState).toBe(WebSocket.OPEN);
    phone.close();
  });
});

describe.each(adapters)('%s adapter: a live socket whose user changes', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName); // the check's own interval is a minute: a close within the test is the change's
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('is closed at once when its session signs out', async () => {
    const org = `org-${crypto.randomUUID()}`;
    const token = await setRole(h, 'bo', org, 'user');
    const phone = await Window.open(h, org, 'bo');
    const closed = closeOf(phone);

    await api(h, 'POST', '/api/auth/signout', { token });

    expect(await closed).toBe(4401);
  });

  it('is closed at once when an Admin removes its member', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'user');
    const phone = await Window.open(h, org, 'bo');
    const closed = closeOf(phone);

    await api(h, 'DELETE', '/api/users/bo', { user: 'anna', org });

    expect(await closed).toBe(4401);
  });

  it('is closed at once when an Admin gives its member another role', async () => {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    await setRole(h, 'bo', org, 'admin');
    const phone = await Window.open(h, org, 'bo');
    const closed = closeOf(phone);

    await api(h, 'PATCH', '/api/users/bo', { user: 'anna', org, body: { role: 'user' } });

    expect(await closed).toBe(4401);
  });
});
