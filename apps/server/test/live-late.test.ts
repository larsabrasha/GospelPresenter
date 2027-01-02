// A report the network held on a window's old connection, and let go once its new one had reported (spec 04 LIVE-R47,
// issue 181), on every adapter: it changes nothing. And the reports that look like it and are not, which count as before.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LiveOwnState } from '@gp/core';
import { device, setRole, startAdapter, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { Viewer } from './output-viewer.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const ORG = 'org-late';
/** A report of S1 on the screen K1 and the public output D1, showing `text`; `rev` counts the window's changes. */
function showing(text: string, rev: number, over: Partial<LiveOwnState> = {}) {
  const slide = { kind: 'song' as const, text, verses: null, image: null, credits: null };
  const pointer = { itemId: 'I1', partIndex: rev, black: false, overlayId: null, rev };
  return ownState('S1', { outputs: ['K1', 'D1'], pointer, slide: { ...slide, themeId: 'classic', overlay: null }, canvas: { slide, themeId: 'classic', overlay: null }, ...over });
}
/** The same with Släck on. */
const black = (rev: number) => showing('', rev, { pointer: { itemId: 'I1', partIndex: 1, black: true, overlayId: null, rev }, slide: null, canvas: null });

describe.each(adapters)('%s adapter: a presentation reported on two connections', (adapterName) => {
  let h: Harness;
  const open: { close(): void }[] = [];
  const track = <T extends { close(): void }>(x: T) => (open.push(x), x);

  beforeAll(async () => {
    h = await startAdapter(adapterName);
    await setRole(h, 'anna', ORG, 'admin');
    const admin = await device(h, ORG, 'anna', 'admin');
    await admin.client.mutate('createDisplay', { id: 'K1', name: 'Kyrksal', code: 'kyrksam', kind: 'screen' });
    await admin.client.mutate('createDisplay', { id: 'D1', name: 'Kyrkkaffet', code: 'bcdefgh', kind: 'public' });
    await admin.client.sync();
    await admin.client.close();
  }, 60_000);
  afterAll(() => h?.close());
  afterEach(async () => {
    const last = await connect();
    await report(last, showing('', 1000)); // it owns S1 now, whoever did, so it may end it
    last.send({ type: 'end', sessionId: 'S1' });
    await dealtWith(last);
    for (const x of open.splice(0)) x.close();
  });

  const connect = async () => track(await Window.open(h, ORG, 'anna'));
  /** Waits until the server has dealt with all `w` sent. */
  async function dealtWith(w: Window) {
    w.send({ type: 'end', sessionId: 'no-such' });
    await w.next((m) => m.type === 'error' && m.error === 'not-found');
  }
  async function report(w: Window, state: LiveOwnState) {
    w.send({ type: 'own', state });
    await dealtWith(w);
  }
  /** The screen and a phone on Följ med, and what each was sent to show, in order. */
  async function outputs() {
    const tv = track(await Viewer.open(h, 'kyrksam', undefined, 'display'));
    const phone = track(await Viewer.open(h, 'bcdefgh'));
    await Promise.all([tv, phone].map((v) => v.next((e) => e.type === 'idle')));
    return {
      shown: () => ({
        tv: tv.events.flatMap((e) => (e.type === 'canvas' ? [e.canvas?.slide?.text ?? 'black'] : [])),
        phone: phone.events.flatMap((e) => (e.type === 'slide' ? [e.slide.text] : [])),
      }),
      /** Waits until both have heard what `w`'s reports so far sent them, by one more report that shows `text`. */
      async settled(w: Window, text: string, rev: number) {
        await report(w, showing(text, rev));
        await tv.next((e) => e.type === 'canvas' && e.canvas?.slide?.text === text);
        await phone.next((e) => e.type === 'slide' && e.slide.text === text);
      },
    };
  }
  /** The pointer's `rev` the server holds for S1, as a window opened now is told. */
  const held = async () => {
    const w = await connect();
    return w.messages.flatMap((m) => (m.type === 'sessions' ? m.sessions : [])).find((s) => s.id === 'S1')?.pointer.rev;
  };

  it('leaves the newer slide on the screen and in Följ med when the old connection’s report comes late', async () => {
    const o = await outputs();
    const old = await connect();
    await report(old, showing('Vers 1', 1));
    const now = await connect();
    await report(now, showing('Vers 5', 5));

    await report(old, showing('Vers 3', 3));
    const rev = await held();
    await o.settled(now, 'Vers 6', 6);

    expect([rev, o.shown()]).toEqual([5, { tv: ['Vers 1', 'Vers 5', 'Vers 6'], phone: ['Vers 1', 'Vers 5', 'Vers 6'] }]);
  });

  it('leaves it also when nothing had come on the old connection before', async () => {
    const o = await outputs();
    const old = await connect();
    const now = await connect();
    await report(now, showing('Vers 5', 5));

    await report(old, showing('Vers 3', 3));
    await o.settled(now, 'Vers 6', 6);

    expect(o.shown()).toEqual({ tv: ['Vers 5', 'Vers 6'], phone: ['Vers 5', 'Vers 6'] });
  });

  it('leaves the screen black when Släck was pressed after the late slide', async () => {
    const o = await outputs();
    const old = await connect();
    await report(old, showing('Vers 1', 1));
    const now = await connect();
    await report(now, black(5));

    await report(old, showing('Vers 3', 3));
    await o.settled(now, 'Vers 6', 6);

    expect(o.shown()).toEqual({ tv: ['Vers 1', 'black', 'Vers 6'], phone: ['Vers 1', 'Vers 6'] });
  });

  it('shows what a window loaded anew reports, though it counts from fewer changes than the connection it left', async () => {
    const o = await outputs();
    await report(await connect(), showing('Vers 9', 9));

    await o.settled(await connect(), 'Vers 2', 2);

    expect([await held(), o.shown().tv]).toEqual([2, ['Vers 9', 'Vers 2']]);
  });

  it('shows what the older of two tabs that share the session reports, as its change is the newer', async () => {
    const o = await outputs();
    const first = await connect();
    await report(first, showing('Vers 1', 1));
    await report(await connect(), showing('Vers 1', 1));

    await o.settled(first, 'Vers 2', 2);

    expect(o.shown().tv.at(-1)).toBe('Vers 2');
  });

  it('shows what the older connection reports once the newer is closed, whatever it counts from', async () => {
    const o = await outputs();
    const first = await connect();
    const second = await connect();
    await report(second, showing('Vers 9', 9));
    second.close();
    await first.sessions((s) => s.some((x) => !x.ownerOnline));

    await o.settled(first, 'Vers 2', 2);

    expect(o.shown().tv).toEqual(['Vers 9', 'Vers 2']);
  });

  it('takes a count that begins again on the same connection, as a kiosk’s does each time it goes free', async () => {
    const o = await outputs();
    const w = await connect();
    await report(w, showing('Vers 7', 7));

    await o.settled(w, 'Vers 0', 0);

    expect([await held(), o.shown().tv]).toEqual([0, ['Vers 7', 'Vers 0']]);
  });
});
