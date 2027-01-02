// A new feature at a public output, on every server adapter (docs/new-features.md, "In the middle of a showing"): each
// server asks for its own organisation as a showing begins. What a showing does with the answer: live-features.test.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { NEW_FEATURES, type PublicSlide } from '@gp/core';
import { device, setRole, startAdapter, type AdapterName } from './harness.ts';
import { ownState, Window } from './live-window.ts';
import { randomViewer, Viewer } from './output-viewer.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

/** A song under an overlay that has no translation, which a guest is told only where the feature is on. */
const SHOWN: PublicSlide = { kind: 'song', text: 'Lyktorna lyser', verses: null, image: null, credits: null, themeId: 'light', overlay: 'Kaffe', overlayTranslations: [] };

describe.each(adapters)('%s adapter: a guest, of an overlay that is not translated', (adapter) => {
  const open: (() => unknown)[] = [];
  afterEach(async () => {
    for (const close of open.splice(0).toReversed()) await close();
  });

  /** A guest and a window that presents, on a server with the new features' `setting`. */
  async function church(setting: 'on' | 'off') {
    const h = await startAdapter(adapter, { newFeatures: { setting, list: NEW_FEATURES } });
    open.push(() => h.close());
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    const d = await device(h, org, 'anna', 'admin');
    open.push(() => d.client.close());
    await d.client.mutate('createDisplay', { id: 'D1', name: 'Kyrkkaffet', code: 'abcdefg', kind: 'public' });
    await d.client.sync();
    const guest = await Viewer.open(h, 'abcdefg', randomViewer());
    open.push(() => guest.close());
    const owner = await Window.open(h, org, 'anna');
    open.push(() => owner.close());
    const show = (slide: PublicSlide) => owner.send({ type: 'own', state: ownState('S1', { outputs: ['D1'], slide }) });
    return { guest, show };
  }

  it('is told so where the feature is on', async () => {
    const { guest, show } = await church('on');

    show(SHOWN);

    expect(await guest.next((e) => e.type === 'slide' && !!e.slide.overlayTranslations)).toEqual({ type: 'slide', slide: SHOWN, rev: 1 });
  });

  it('is sent the slide as before it, and once, where it is off', async () => {
    const { guest, show } = await church('off');
    const { overlayTranslations: _, ...before } = SHOWN;

    show(SHOWN);
    await guest.next((e) => e.type === 'slide');
    show({ ...SHOWN, text: 'Nästa vers' }); // by now the answer to the first has come, or comes with this
    await guest.next((e) => e.type === 'slide' && e.slide.text === 'Nästa vers');

    const slides = guest.events.filter((e) => e.type === 'slide');
    expect(JSON.stringify(slides)).toBe(JSON.stringify([before, { ...before, text: 'Nästa vers' }].map((slide) => ({ type: 'slide', slide, rev: 1 }))));
  });
});
