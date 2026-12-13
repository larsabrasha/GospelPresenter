// Whether the host may restart into a newer desktop version (spec 06 DESK-R13): only when no device presents through
// it, as a restart closes every connection. Node only: the desktop host's server.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a.startsWith('node')) as AdapterName[];

describe.each(adapters)('%s adapter: whether anything is presented through the host', (adapterName) => {
  let h: Harness;
  let org: string;
  const open: Window[] = [];

  // A server of its own per test: a session whose owner went away still counts until it is abandoned (LIVE-R50).
  beforeEach(async () => {
    h = await startAdapter(adapterName);
    org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
  }, 60_000);
  afterEach(async () => {
    for (const w of open.splice(0)) w.close();
    await h?.close();
  });

  it('says nothing is presented when no session is live', async () => {
    open.push(await Window.open(h, org, 'anna'));

    const presenting = await h.presenting!();

    expect(presenting).toBe(false);
  });

  it("says something is presented while another device's session is live", async () => {
    const tablet = await Window.open(h, org, 'anna');
    open.push(tablet);
    tablet.send({ type: 'own', state: ownState('S1') });
    await tablet.sessions((s) => s.length === 1);

    const presenting = await h.presenting!();

    expect(presenting).toBe(true);
  });

  it('says nothing is presented once the session has ended', async () => {
    const tablet = await Window.open(h, org, 'anna');
    open.push(tablet);
    tablet.send({ type: 'own', state: ownState('S1') });
    await tablet.sessions((s) => s.length === 1);
    tablet.send({ type: 'end', sessionId: 'S1' });
    await tablet.sessions((s) => s.length === 0);

    const presenting = await h.presenting!();

    expect(presenting).toBe(false);
  });
});
