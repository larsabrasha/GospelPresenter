import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTheme, type LiveOwnState, type LivePointer, type PublicTranslation } from '@gp/core';

// The owner's hook as it runs in the page, without one: its effects at once, its refs as they are.
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useEffect: (fn: () => unknown) => void fn(),
  useRef: (v: unknown) => ({ current: v }),
}));
globalThis.dispatchEvent ??= () => true;
globalThis.addEventListener ??= () => undefined;
(globalThis as Record<string, unknown>).window ??= { gpDesktop: { deviceName: 'Datorn' } };

import type { ReadDb } from '../src/db/share.ts';
import { setOutput, useLiveOwner as startOwner } from '../src/live/owner.ts';

const at = (partIndex: number, over: Partial<LivePointer> = {}) => ({ presentationId: 'PR', itemId: 'I1', partIndex, black: false, overlayId: null, rev: partIndex + 1, ...over }) as LivePointer;
const ukrainian = (part: number): PublicTranslation[] => [{ lang: 'uk', text: `Куплет ${part}` }];

/** An owner whose translations take `ms` to read, each slide its own; `languages`, those the organisation has chosen. */
function owner({ ms = 0, read, languages = ['uk'], kind = 'song' }: { ms?: number; read?: () => Promise<PublicTranslation[]>; languages?: string[]; kind?: string } = {}) {
  const sent: (LiveOwnState | null)[] = [];
  const reads: string[] = [];
  let chosen = languages;
  let part = 0;
  let tell: (p: LivePointer) => void = () => undefined;
  let changed: (tables?: ReadonlySet<string>) => void = () => undefined;
  const live = {
    pointer: at(0),
    itemOverlays: new Map(),
    subscribe: (fn: (p: LivePointer) => void) => ((tell = fn), fn(live.pointer), () => undefined),
    set: () => undefined,
    setVideo: () => undefined,
  };
  const none = () => () => undefined;
  const link = { own: (s: LiveOwnState | null) => void sent.push(s), subscribe: none, onCommand: none, onAudioCommand: none, onVideoCommand: none, onError: none, onReleased: none, onRejoined: none, sessions: [], online: [], screens: [] };
  const playback = { follow: () => undefined, audio: { state: () => null, subscribe: none }, video: { state: () => null, live: () => null, next: () => null, subscribe: none } };
  const db = {
    query: async () => [{ id: 'translationLanguages', value: JSON.stringify(chosen) }],
    onChange: (fn: typeof changed) => ((changed = fn), () => undefined),
    view: async (name: string, a: { partIndex: number }) => {
      reads.push(name);
      if (name === 'liveSlideView') {
        part = a.partIndex;
        return { name: 'Söndag', slide: { key: `P${part}`, kind, text: `Vers ${part}`, verses: null, image: null, label: null, credits: null }, theme: resolveTheme('classic', null as never), overlay: null };
      }
      if (name !== 'slideTranslationsView') return [];
      const of = part;
      return read ? read() : new Promise((resolve) => setTimeout(() => resolve(ukrainian(of)), ms));
    },
  } as unknown as ReadDb;
  startOwner(live as never, link as never, db, 'S1', playback as never);
  return {
    sent,
    reads,
    go: (p: LivePointer) => ((live.pointer = p), tell(p)),
    choose: (codes: string[]) => ((chosen = codes), changed(new Set(['org_settings']))),
    /** What the phones were sent: each slide's text, and its translation where it had one. */
    phones: () => sent.map((s) => [s?.slide?.text, s?.slide?.translations?.[0]?.text]),
  };
}

describe("a song's translations in the report (LIVE-R81)", () => {
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  beforeEach(() => {
    vi.useFakeTimers();
    setOutput('D1', true);
  });
  afterEach(() => void vi.useRealTimers());

  it('go with the slide, in the one report there is', async () => {
    const o = owner({ ms: 20 });

    await pass(1000);

    expect(o.phones()).toEqual([['Vers 0', 'Куплет 0']]);
  });

  it('never keep the slide from the screens and phones when they do not come', async () => {
    const o = owner({ read: () => new Promise(() => undefined) });

    await pass(200);

    expect([o.phones(), o.sent[0]?.canvas?.slide?.text]).toEqual([[['Vers 0', undefined]], 'Vers 0']);
  });

  it('come in a second report when they are slow', async () => {
    const o = owner({ ms: 400 });

    await pass(1000);

    expect(o.phones()).toEqual([['Vers 0', undefined], ['Vers 0', 'Куплет 0']]);
  });

  it('are left out when they cannot be read', async () => {
    const o = owner({ read: () => Promise.reject(new Error('no such table')) });

    await pass(1000);

    expect(o.phones()).toEqual([['Vers 0', undefined]]);
  });

  it.each([300, 50])('do not hold back slides changed every %i ms', async (every) => {
    const o = owner({ ms: 400 });

    for (let part = 1; part <= 12; part++) {
      await pass(every);
      o.go(at(part));
    }

    expect(o.sent.length).toBeGreaterThanOrEqual(Math.floor((12 * every) / 300));
  });

  it('never come to another slide when they are late', async () => {
    const o = owner({ ms: 400 });
    await pass(300);

    o.go(at(1));
    await pass(1000);

    expect(o.phones()).toEqual([['Vers 0', undefined], ['Vers 1', undefined], ['Vers 1', 'Куплет 1']]);
  });

  it('stay with a slide told again while they are read once more', async () => {
    let first = true;
    const o = owner({ read: () => (first ? ((first = false), Promise.resolve(ukrainian(0))) : new Promise(() => undefined)) });
    await pass(200);

    o.go(at(0, { rev: 5 }));
    await pass(200);

    expect(o.phones()).toEqual([['Vers 0', 'Куплет 0'], ['Vers 0', 'Куплет 0']]);
  });

  it.each([
    ['black', at(0, { black: true, rev: 2 }), [[undefined, undefined]]],
    ['ended', at(0, { presentationId: null as never, itemId: null, rev: 2 }), [[undefined, undefined]]],
  ])('are not sent once it is %s', async (_what, pointer, expected) => {
    const o = owner({ ms: 100 });
    await pass(20);

    o.go(pointer);
    await pass(1000);

    expect(o.phones()).toEqual(expected);
  });

  it('are not read for a Bible text', async () => {
    const o = owner({ kind: 'bible' });

    await pass(1000);

    expect([o.phones(), o.reads.includes('slideTranslationsView')]).toEqual([[['Vers 0', undefined]], false]);
  });

  it('are not read where no languages are chosen, from the first slide after that is known', async () => {
    const o = owner({ languages: [] });
    await pass(1000);
    o.reads.length = 0;

    o.go(at(1));
    await pass(1000);

    expect([o.phones().at(-1), o.reads]).toEqual([['Vers 1', undefined], ['liveSlideView']]);
  });

  it('come to the slide that is shown when the first language is chosen', async () => {
    const o = owner({ languages: [] });
    await pass(1000);

    o.choose(['uk']);
    await pass(1000);

    expect(o.phones().at(-1)).toEqual(['Vers 0', 'Куплет 0']);
  });
});
