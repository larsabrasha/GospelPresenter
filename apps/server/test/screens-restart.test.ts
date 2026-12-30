// A saved screen through a restart of the server, on every adapter (spec 04 LIVE-R24, issue 71): the server is stopped
// and another started on the same data, as a host restarted or an organisation's object made anew on Cloudflare. Who
// is back first is the test's to say. The rules one by one, on a clock of the test's, are in live-restart.test.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Canvas, LiveServerMessage } from '@gp/core';
import { device, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { Viewer } from './output-viewer.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const ORG = 'org-restart';
const canvas = (text: string): Canvas => ({ slide: { kind: 'song', text, verses: null, image: null, credits: null }, themeId: 'classic', overlay: null });
const report = (text: string, outputs: string[]) => ({ type: 'own', state: ownState('S1', { outputs, canvas: canvas(text) }) });
/** What a screen was sent to draw, in order: a slide's text, 'black', or 'name' when it waits. */
const drawn = (tv: Viewer) => tv.events.flatMap((e) => (e.type === 'canvas' ? [e.canvas?.slide?.text ?? 'black'] : e.type === 'idle' ? ['name'] : []));

describe.each(adapters)('%s adapter: the server starts again while a saved screen shows a slide', (adapterName) => {
  let h: Harness | undefined;
  let dataDir = '';
  const open: { close(): void }[] = [];
  const track = <T extends { close(): void }>(x: T) => (open.push(x), x);
  afterEach(async () => {
    for (const x of open.splice(0)) x.close();
    await h?.close();
    rmSync(dataDir, { recursive: true, force: true });
  });

  const anna = async () => track(await Window.open(h!, ORG, 'anna'));
  const screen = async () => track(await Viewer.open(h!, 'kyrksam', undefined, 'display'));
  const bound = (w: Window) => (w.messages.filter((m): m is Extract<LiveServerMessage, { type: 'sessions' }> => m.type === 'sessions').at(-1)?.sessions[0]?.outputs ?? []).map((o) => o.id);

  /** Stops the server, its connections with it, and starts another on the same data. */
  async function restart() {
    for (const x of open.splice(0)) x.close();
    await h!.close();
    h = await startAdapter(adapterName, { dataDir });
    await setRole(h, 'anna', ORG, 'admin'); // a session of the new server's: it may have another address
  }

  /** Anna presents S1 on Kyrksal, and the server has started again. */
  async function restarted() {
    dataDir = mkdtempSync(join(tmpdir(), 'gp-restart-'));
    h = await startAdapter(adapterName, { dataDir });
    await setRole(h, 'anna', ORG, 'admin');
    const admin = await device(h, ORG, 'anna', 'admin');
    await admin.client.mutate('createDisplay', { id: 'K1', name: 'Kyrksal', code: 'kyrksam', kind: 'screen' });
    await admin.client.sync();
    await admin.client.close();
    const tv = await screen();
    await tv.next((e) => e.type === 'idle');
    (await anna()).send(report('Vers 1', ['K1']));
    await tv.next((e) => e.type === 'canvas');
    await restart();
  }

  it('shows the slide by itself, still chosen, when the presenter is back first, also after another restart', async () => {
    await restarted();

    for (const text of ['Vers 2', 'Vers 3']) {
      const owner = await anna();
      owner.send(report(text, ['K1']));
      await owner.sessions((s) => s.length === 1 && s[0]!.ownerOnline);
      const tv = await screen();
      await tv.next((e) => e.type === 'canvas' || e.type === 'idle');

      expect([bound(owner), drawn(tv)]).toEqual([['K1'], [text]]);
      await restart();
    }
  }, 60_000);

  it('does not come back when it was switched off while the server was away, though its page is back first', async () => {
    await restarted();
    const tv = await screen();
    await tv.next((e) => e.type === 'canvas');
    const owner = await anna();

    owner.send(report('Vers 2', []));
    await waitFor(async () => drawn(tv).length === 2, 5000);

    expect([bound(owner), drawn(tv)]).toEqual([[], ['Vers 1', 'name']]);
  }, 60_000);
});
