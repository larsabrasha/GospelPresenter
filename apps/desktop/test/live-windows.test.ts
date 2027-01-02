// Two windows of one device on a live server (spec 04 LIVE-R50, issue 71): the web app's own LiveLink against the
// server's own LiveHub, with only the network between them made here. The desktop app is where both are at hand.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumedSession, SCREEN_IDLE_MS, type LiveOwnState, type LiveSessionInfo, type WatchEvent } from '@gp/core';
import { LiveHub } from '../../server/src/live-hub.ts';
import type { LiveSocket } from '../../server/src/live-socket.ts';
import { ownState } from '../../server/test/live-window.ts';

const require = createRequire(import.meta.url);

let hub: LiveHub;
/** The sockets the server takes for open. */
let listed: LiveSocket[] = [];
/** The windows that cannot reach the server. */
const offline = new Set<string>();
/** Those whose tries get no answer at all, neither open nor refused. */
const unanswered = new Set<string>();
let sockets: Wire[] = [];

/** A window's WebSocket, with the server's end of it: what one sends reaches the other a moment later. The window's name is its protocol. */
class Wire extends EventTarget {
  static OPEN = 1;
  readyState = 0;
  readonly end: LiveSocket;
  constructor(
    _url: string,
    readonly protocols: string[],
  ) {
    super();
    const send = (data: string) => setTimeout(() => this.readyState === 1 && this.dispatchEvent(Object.assign(new Event('message'), { data })), 0);
    const order = sockets.push(this);
    this.end = { id: `socket-${order}`, userId: 'anna', role: 'admin', order, owns: [], send };
    setTimeout(() => {
      if (unanswered.has(protocols[0]!)) return;
      if (offline.has(protocols[0]!)) return this.lost();
      this.readyState = 1;
      listed.push(this.end);
      this.dispatchEvent(new Event('open'));
      hub.opened(this.end);
    }, 0);
  }
  send(data: string) {
    setTimeout(() => listed.includes(this.end) && this.readyState === 1 && hub.message(this.end, data), 0);
  }
  /** The window finds its connection gone; the server only as `noticed` says so. */
  lost() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  noticed() {
    if (!listed.includes(this.end)) return;
    listed = listed.filter((s) => s !== this.end);
    hub.closed(this.end, 1006);
  }
  close() {
    this.lost();
    this.noticed();
  }
}
vi.stubGlobal('WebSocket', Wire);
vi.stubGlobal('location', { origin: 'http://kyrkan.local' });
/** What the browser keeps, one for each computer; the code run now is on `computer`. */
const kept = new Map<string, Map<string, string>>();
let computer = 'kyrkan';
const storage = () => kept.get(computer) ?? kept.set(computer, new Map()).get(computer)!;
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storage().get(key) ?? null,
  setItem: (key: string, value: string) => void storage().set(key, value),
  removeItem: (key: string) => void storage().delete(key),
});
const { LiveLink } = await import('../../web/src/live/remote.ts');
const { rememberOwned } = await import('../../web/src/live/sessionIds.ts');

const links: InstanceType<typeof LiveLink>[] = [];
/** What the TV K1 was sent. */
let sent: WatchEvent[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(':memory:');
  db.exec('CREATE TABLE displays (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL)');
  db.exec('CREATE TABLE org_settings (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  db.exec(`INSERT INTO displays (id, name, code, kind) VALUES ('K1', 'Kyrksal', 'code-K1', 'screen')`);
  hub = new LiveHub({ query: (sql, params = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[] }, () => listed);
  screenOn();
});

/** The TV K1's page opens, and closes. */
const screen = { send: (e: WatchEvent) => void sent.push(e), close: () => undefined };
const screenOn = () => hub.watch('K1', 'code-K1', 'v-K1', screen, { orgName: 'Kyrkan', outputName: 'Kyrksal' }, true);
const screenOff = () => hub.unwatch('K1', 'v-K1', screen);

afterEach(() => {
  for (const link of links.splice(0)) link.close();
  hub.dispose();
  [listed, sockets, sent] = [[], [], []];
  offline.clear();
  unanswered.clear();
  kept.clear();
  computer = 'kyrkan';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** Longer than a window waits between its tries (LIVE-R51). */
const NEXT_TRY = 31_000;

async function open(name: string) {
  const link = new LiveLink([name]);
  links.push(link);
  await pass(10);
  return link;
}

/** The window's newest socket breaks, and it does not reach the server again until `back`. */
function lose(name: string, { noticed }: { noticed: boolean }): Wire {
  const wire = sockets.findLast((s) => s.protocols[0] === name)!;
  offline.add(name);
  wire.lost();
  if (noticed) wire.noticed();
  return wire;
}
async function back(name: string) {
  offline.delete(name);
  await pass(NEXT_TRY);
}

/** A report of S1 on K1 that shows `text`, the pointer's `rev` counting the changes. */
const showing = (text: string, rev: number, over: Partial<LiveOwnState> = {}) =>
  ownState('S1', {
    outputs: ['K1'],
    pointer: { itemId: 'I1', partIndex: rev, black: false, overlayId: null, rev },
    canvas: { slide: { kind: 'song', text, verses: null, image: null, credits: null }, themeId: 'classic', overlay: null },
    ...over,
  });

/** What the TV shows: a slide's text, or 'black'. */
const tv = () => {
  const last = sent.at(-1);
  return last?.type === 'canvas' ? (last.canvas?.slide?.text ?? 'black') : last?.type;
};
const s1 = () => hub.sessions().find((s) => s.id === 'S1');

/** Window A shows S1 on the TV, and is without the server as it is stopped. */
async function stoppedWithoutServer(o: { noticed: boolean }) {
  const a = await open('A');
  a.own(showing('A:s vers', 4));
  await pass(10);
  const old = lose('A', o);
  a.own(null);
  return { a, old };
}

/** Window B opens, is asked "Fortsätta presentationen?" about the frozen S1, and goes on with it. */
async function takesOver() {
  const b = await open('B');
  const frozen = b.sessions.find((s) => s.id === 'S1' && !s.ownerOnline) as LiveSessionInfo & { presentationId: string };
  const resumed = resumedSession(frozen, 0);
  b.own(showing('B:s vers', resumed.pointer.rev, { outputs: resumed.outputs }));
  await pass(10);
  return b;
}

describe('Avsluta in a window without the server', () => {
  it('ends the presentation as the window is back, when no other window goes on with it', async () => {
    await stoppedWithoutServer({ noticed: true });

    await back('A');

    expect([s1(), tv()]).toEqual([undefined, 'black']);
  });

  it('leaves the presentation to another window that has gone on with it meanwhile', async () => {
    await stoppedWithoutServer({ noticed: true });
    await takesOver();

    await back('A');

    expect([s1()?.ownerOnline, tv()]).toEqual([true, 'B:s vers']);
  });

  it('leaves it to that window also when that one loses the server for a moment, before the first is back', async () => {
    await stoppedWithoutServer({ noticed: true });
    await takesOver();
    lose('B', { noticed: true });

    await back('A');
    const meanwhile = tv();
    await back('B');

    expect([meanwhile, s1()?.ownerOnline, tv()]).toEqual(['B:s vers', true, 'B:s vers']);
  });

  it('leaves it to that window also when that one loses the server for a moment, after the first is back', async () => {
    await stoppedWithoutServer({ noticed: true });
    await takesOver();
    await back('A');
    lose('B', { noticed: true });
    await pass(1_000);
    const meanwhile = tv();

    await back('B');

    expect([meanwhile, s1()?.ownerOnline, tv()]).toEqual(['B:s vers', true, 'B:s vers']);
  });

  it('ends the presentation once the server notices that the window’s old connection is gone, and not before', async () => {
    const { old } = await stoppedWithoutServer({ noticed: false });
    await back('A');
    const before = tv();

    old.noticed();
    await pass(10);

    expect([before, s1(), tv()]).toEqual(['A:s vers', undefined, 'black']);
  });

  it('ends the presentation at once when the window presents again and stops, though its old connection is not noticed', async () => {
    const { a } = await stoppedWithoutServer({ noticed: false });
    await back('A');

    a.own(showing('A igen', 6));
    a.own(null);
    await pass(10);

    expect([s1(), tv()]).toEqual([undefined, 'black']);
  });
});

describe('a presenting window whose connection is made again (issue 169)', () => {
  it('leaves the TV as it was, not sent another picture or black, when a try got no answer and the next one did', async () => {
    const a = await open('A');
    a.own(showing('A:s vers', 4));
    await pass(10);
    const before = sent.length;
    unanswered.add('A');
    lose('A', { noticed: true });
    await pass(20_000);

    unanswered.clear();
    await back('A'); // the try on its way is still unanswered: given up, and another is made
    await pass(15_000);

    const pictures = sent.slice(before).filter((e) => e.type !== 'canvas' || e.canvas?.slide?.text !== 'A:s vers');
    expect([s1()?.ownerOnline, tv(), pictures]).toEqual([true, 'A:s vers', []]);
  });

  it('leaves the TV at the newer slide when a report the network held on the old connection comes after it (issue 181)', async () => {
    const a = await open('A');
    a.own(showing('Vers 1', 1));
    await pass(10);
    const old = lose('A', { noticed: false });
    a.own(showing('Vers 5', 5));
    await back('A');
    const before = tv();

    hub.message(old.end, JSON.stringify({ type: 'own', state: showing('Vers 3', 3) }));

    expect([before, tv(), s1()?.pointer.rev]).toEqual(['Vers 5', 'Vers 5', 5]);
  });

  it('keeps one connection in a tab out of sight, and its TV until 4 hours after the last slide (LIVE-R43)', async () => {
    const every = globalThis.setInterval;
    vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms: number) => every(fn, Math.max(ms, 60_000))) as typeof setInterval);
    const a = await open('A');
    a.own(showing('A:s vers', 4));

    await pass(SCREEN_IDLE_MS - 1_000);
    const before = tv();
    await pass(2_000);

    expect([sockets.length, before, tv()]).toEqual([1, 'A:s vers', 'idle']);
  });
});

describe('a screen back from a break that the window had chosen all along (issue 124)', () => {
  const on = showing('Vers 1', 1);
  const off = { ...on, outputs: [] };
  /** A window with K1 on, which answers `rejoined` as the page does (owner.ts): with K1 chosen, and a report. */
  async function chosenAllAlong() {
    const a = await open('A');
    a.onRejoined(() => a.own(on));
    a.own(on);
    await pass(10);
    screenOff();
    await pass(60_000);
    return a;
  }
  const bound = () => s1()?.outputs.map((o) => o.id);

  it('stays off when it is switched off the first time', async () => {
    const a = await chosenAllAlong();
    screenOn();
    await pass(10);
    const before = [bound(), tv()];

    a.own(off);
    await pass(10);

    expect([before, bound(), tv()]).toEqual([[['K1'], 'Vers 1'], [], 'idle']);
  });

  it('comes on again when it was switched off before the window heard that it was back', async () => {
    const a = await chosenAllAlong();
    screenOn();

    a.own(off);
    await pass(10);

    expect([bound(), tv()]).toEqual([['K1'], 'Vers 1']);
  });

  it('stays off when the window lost the server as the screen came back', async () => {
    const a = await chosenAllAlong();
    lose('A', { noticed: true });
    screenOn();
    await back('A');

    a.own(off);
    await pass(10);

    expect([bound(), tv()]).toEqual([[], 'idle']);
  });
});

describe('Avsluta after more tabs of the computer had the presentation open (issue 116)', () => {
  /** A tab that shows the presentation, as its session `id`, and as the page does keeps the id on its computer (owner.ts). */
  async function tab(name: string, id: string, over: Partial<LiveOwnState> = {}) {
    const link = await open(name);
    rememberOwned(id);
    link.own(ownState(id, over));
    await pass(10);
    return link;
  }
  const closed = async (link: InstanceType<typeof LiveLink>) => {
    link.close();
    await pass(10);
  };
  /** What a phone that would control P says (RemoteLive.tsx). */
  const phone = () => {
    const shown = hub.sessions().filter((s) => s.presentationId === 'P');
    return shown.length > 1 ? 'several' : !shown.length ? 'none' : shown[0]!.ownerOnline ? 'controls' : 'lost contact';
  };

  it.each([1, 2, 3])('leaves nothing to control with %i of them closed', async (n) => {
    const a = await tab('A', 'S1');
    for (let i = 0; i < n; i++) await closed(await tab(`B${i}`, `T${i}`));

    a.own(null);
    await pass(10);

    expect(phone()).toBe('none');
  });

  it('leaves nothing to control when the window was loaded anew after the tab closed', async () => {
    const a = await tab('A', 'S1');
    await closed(await tab('B', 'S2'));
    await closed(a);
    const again = await tab('A', 'S1');

    again.own(null);
    await pass(10);

    expect(phone()).toBe('none');
  });

  it('leaves nothing to control when it is the first tab that closed', async () => {
    const a = await tab('A', 'S1');
    const b = await tab('B', 'S2');
    await closed(a);

    b.own(null);
    await pass(10);

    expect(phone()).toBe('none');
  });

  it('never has the phone say on the way that the computer lost contact', async () => {
    const a = await tab('A', 'S1');
    await closed(await tab('B', 'S2'));
    const controller = await open('phone');
    const lists: (boolean | undefined)[] = [];
    controller.subscribe(() => lists.push(controller.sessions.length ? controller.sessions.some((s) => s.ownerOnline) : undefined));

    a.own(null);
    await pass(10);

    expect([lists.includes(false), lists.at(-1)]).toEqual([false, undefined]);
  });

  it('leaves nothing to control once the server notices that the tab is gone', async () => {
    const a = await tab('A', 'S1');
    await tab('B', 'S2');
    const old = lose('B', { noticed: false });
    a.own(null);
    await pass(10);

    old.noticed();
    await pass(10);

    expect(phone()).toBe('none');
  });

  it('leaves nothing to control once the window is back, when it was without the server', async () => {
    const a = await tab('A', 'S1');
    await closed(await tab('B', 'S2'));
    lose('A', { noticed: true });
    a.own(null);

    await back('A');

    expect(phone()).toBe('none');
  });

  it('changes nothing before Avsluta: a screen the closed tab had on keeps its slide, and goes black with it', async () => {
    const a = await tab('A', 'S1');
    await closed(await tab('B', 'S2', { ...showing('B:s vers', 1), sessionId: 'S2' }));
    a.own(ownState('S1', { pointer: { itemId: 'I1', partIndex: 1, black: false, overlayId: null, rev: 2 } }));
    await pass(10);
    const before = tv();

    a.own(null);
    await pass(10);

    expect([before, tv()]).toEqual(['B:s vers', 'black']);
  });

  it('leaves another computer that lost its contact as it was', async () => {
    computer = 'sakristian';
    await closed(await tab('B', 'S2'));
    computer = 'kyrkan';
    const a = await tab('A', 'S1');

    a.own(null);
    await pass(10);

    expect(phone()).toBe('lost contact');
  });

  it('leaves another computer that shows the presentation too', async () => {
    computer = 'sakristian';
    await tab('B', 'S2');
    computer = 'kyrkan';
    const a = await tab('A', 'S1');
    const both = phone();

    a.own(null);
    await pass(10);

    expect([both, phone()]).toEqual(['several', 'controls']);
  });

  it('leaves another presentation the computer left frozen', async () => {
    await closed(await tab('B', 'S2', { presentationId: 'Q' }));
    const a = await tab('A', 'S1');

    a.own(null);
    await pass(10);

    expect(hub.sessions().map((s) => s.id)).toEqual(['S2']);
  });

  it('leaves the closed tab’s presentation to a window that has gone on with it meanwhile', async () => {
    const a = await tab('A', 'S1');
    await closed(await tab('B', 'S2'));
    lose('A', { noticed: true });
    a.own(null);
    await tab('C', 'S2', { pointer: { itemId: 'I1', partIndex: 0, black: false, overlayId: null, rev: 2 } });
    lose('C', { noticed: true });

    await back('A');

    expect(hub.sessions().map((s) => s.id)).toContain('S2');
  });
});
