import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveOwnState } from '@gp/core';
import { FakeSocket } from './fakeSocket.ts';
import { LiveLink } from '../src/live/remote.ts';

// A controller's page watches its contact with the server (issue 73): silence is found without a press, and the server
// is tried again as soon as there is reason to, on a socket made here, under a clock the test moves.

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const browser = new EventTarget();
vi.stubGlobal('document', page);
vi.stubGlobal('addEventListener', browser.addEventListener.bind(browser));
vi.stubGlobal('removeEventListener', browser.removeEventListener.bind(browser));

const socket = () => FakeSocket.made.at(-1)!;
const sent = (type: string) => FakeSocket.made.flatMap((s) => s.sent as { type: string }[]).filter((m) => m.type === type).length;
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1_000);
const show = (visibilityState: 'visible' | 'hidden') => {
  page.visibilityState = visibilityState;
  page.dispatchEvent(new Event('visibilitychange'));
};
const online = () => browser.dispatchEvent(new Event('online'));
const press = (link: LiveLink) => link.command('S1', { itemId: 'A', partIndex: 1, black: false });
const own = { sessionId: 'S2', presentationId: 'Q', pointer: { partIndex: 0, rev: 1 } } as unknown as LiveOwnState;

let stop: () => void;
let link: LiveLink;
/** A controller's page on an open socket, whose server answers until `silence`. */
function controller() {
  link = new LiveLink([]);
  socket().answers = true;
  socket().open();
  stop = link.watch();
  return link;
}
/** Nothing gets through any more, and nobody is told. */
const silence = () => {
  socket().answers = false;
  socket().lingers = true;
};
/** The network is gone for `n` seconds, in which every try fails at once; from then on a new socket is on its way until opened. */
async function cutFor(n: number) {
  FakeSocket.cut = true;
  socket().close();
  await seconds(n);
  FakeSocket.cut = false;
}
/** 62 s: the page's last try is a second old at least, and its next 3 s away. */
const cutForLong = () => cutFor(62);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  stop?.();
  link?.close();
  FakeSocket.made = [];
  FakeSocket.cut = false;
  FakeSocket.opensAfter = null;
  vi.restoreAllMocks();
  page.visibilityState = 'visible';
  vi.useRealTimers();
});

describe('a network gone silent under a controller’s page', () => {
  it('is no contact within 9 s though nobody presses', async () => {
    controller();
    await seconds(10.1);
    silence();

    await seconds(9);

    expect(link.contact).toBe(false);
  });

  it('is no contact 2 s after a press, also while the page’s own question has longer', async () => {
    controller();
    await seconds(4.9);
    silence();
    await seconds(0.2); // the page asks at 5 s, and waits 4 s for the answer
    press(link);

    await seconds(1.9);
    const early = link.contact;
    await seconds(0.2);

    expect([early, link.contact]).toEqual([true, false]);
  });

  it('is no contact within 9 s of a press though a message sent before it came after', async () => {
    controller();
    silence();
    press(link);
    socket().answer({ type: 'sessions', sessions: [], online: [], screens: [] });

    await seconds(9);

    expect(link.contact).toBe(false);
  });

  it('is left for a new socket after 10 s without an answer, the browser not waited for', async () => {
    controller();
    silence();

    await seconds(16);

    expect(FakeSocket.made.length).toBe(2);
  });

  it('is contact again once the new socket opens, whatever the one left says then', async () => {
    controller();
    silence();
    await seconds(16);
    const left = FakeSocket.made[0]!;

    socket().open();
    left.answer({ type: 'sessions', sessions: [{ id: 'old' }], online: [], screens: [] });

    expect([link.contact, link.sessions]).toEqual([true, []]);
  });
});

it('a slow network, whose answers take 3.9 s, keeps its contact while nobody presses', async () => {
  controller();
  await seconds(1);
  socket().delay = 3_900;
  const seen = new Set<boolean>();
  link.subscribe(() => seen.add(link.contact));

  await seconds(300);

  expect([[...seen], link.contact, FakeSocket.made.length]).toEqual([[], true, 1]);
});

describe('a try to reach the server that neither opens nor fails', () => {
  /** The network is silent, and a new socket on its way since `ago` seconds. */
  async function hanging(ago: number) {
    controller();
    silence();
    while (FakeSocket.made.length < 2) await seconds(0.1);
    await seconds(ago);
  }

  it('is replaced by itself once it is 10 s old, within 6 s', async () => {
    await hanging(9.8);
    const before = FakeSocket.made.length;

    await seconds(6.2);
    socket().open();

    expect([before, FakeSocket.made.length, link.contact]).toEqual([2, 3, true]);
  });

  /** Silent for 5 minutes, and the try on its way `ago` seconds old. */
  async function hangingForLong(ago: number) {
    await hanging(300);
    const count = FakeSocket.made.length;
    while (FakeSocket.made.length === count) await seconds(0.1);
    await seconds(ago);
  }

  it.each(['nobody presses', 'someone presses every second'])('is replaced within 36 s however long the network was silent, while %s', async (who) => {
    await hangingForLong(0);
    const before = FakeSocket.made.length;

    for (let s = 0; s < 36; s++) {
      if (who !== 'nobody presses') press(link);
      await seconds(1);
    }

    expect(FakeSocket.made.length - before).toBe(1);
  });

  it('is not replaced sooner because someone presses', async () => {
    await hanging(9.9);
    const before = FakeSocket.made.length;

    await seconds(0.2);
    press(link);
    await seconds(0);

    expect(FakeSocket.made.length - before).toBe(0);
  });

  it.each([
    ['the browser says that the network is back', () => online()],
    ['the page is shown again', () => show('visible')],
  ])('is replaced at once when it is 10 s old and %s, however long the network was silent', async (_, happens) => {
    await hangingForLong(10);
    const before = FakeSocket.made.length;

    happens();
    await seconds(0);

    expect(FakeSocket.made.length - before).toBe(1);
  });

  it('is left as it is while the page is hidden', async () => {
    await hanging(1);
    show('hidden');

    await seconds(60);

    expect(FakeSocket.made.length).toBe(2);
  });
});

describe('a network on which each new socket takes long to open', () => {
  it.each([
    [8, 'nobody presses', 12],
    [11, 'nobody presses', 15],
    [15, 'nobody presses', 34],
    [30, 'nobody presses', 76],
    [8, 'someone presses every second', 12],
    [11, 'someone presses every second', 15],
    [15, 'someone presses every second', 34],
    [30, 'someone presses every second', 76],
  ])('of %i s: a controller’s page is in contact in the end, while %s', async (opens, who, within) => {
    controller();
    await cutFor(1);
    FakeSocket.opensAfter = opens * 1000;

    for (let s = 0; s < within && !link.contact; s++) {
      if (who !== 'nobody presses') press(link);
      await seconds(1);
    }

    expect(link.contact).toBe(true);
  });
});

describe('while the network is cut and nobody presses (LIVE-R51)', () => {
  it.each([20, 22, 24, 300])('a controller’s page is in contact within 6 s of its return after %i s', async (gone) => {
    controller();
    await cutFor(gone);
    const before = FakeSocket.made.length;

    await seconds(6);
    if (FakeSocket.made.length > before) socket().open();

    expect(link.contact).toBe(true);
  });

  it('it tries every 5 s, spread over a second', async () => {
    let n = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => [0.1, 0.9][n++ % 2]!);
    controller();
    await cutFor(10);
    const made = FakeSocket.made.length;
    const at: number[] = [];
    const start = Date.now();
    FakeSocket.cut = true;

    for (let tenth = 1; tenth <= 200; tenth++) {
      await seconds(0.1);
      if (FakeSocket.made.length > made + at.length) at.push((Date.now() - start) / 1000);
    }

    expect([at.length, new Set(at.map((s) => (s % 5).toFixed(1)))]).toEqual([4, new Set(['0.1', '0.9'])]);
  });

  it.each([
    ['a hidden controller’s page', () => show('hidden')],
    ['a window that is no controller', () => stop()],
    ['a window that presents', () => link.own(own)],
  ])('%s keeps the waits of 0, 2, 5, 10 and 30 s', async (_, otherwise) => {
    controller();
    otherwise();

    await cutFor(62);

    expect(FakeSocket.made.length - 1).toBe(5);
  });
});

it('a controller’s page asks at most every 5 s while the server answers, and keeps its contact', async () => {
  controller();
  const before = sent('ping');

  await seconds(60);

  expect([sent('ping') - before, link.contact, FakeSocket.made.length]).toEqual([12, true, 1]);
});

it('a hidden controller’s page asks no more often than any window', async () => {
  controller();
  await seconds(1);
  show('hidden');
  const before = sent('ping');

  await seconds(18);

  expect(sent('ping') - before).toBe(0);
});

it('a page that is no longer a controller asks no more', async () => {
  controller();
  await seconds(1);
  stop();
  const before = sent('ping');

  await seconds(18);

  expect(sent('ping') - before).toBe(0);
});

describe('the server is tried again at once by a controller’s page', () => {
  it.each([
    ['the browser says that the network is back', () => online()],
    ['the page is shown again', () => show('visible')],
    ['someone presses, and the press is not sent', () => press(link)],
  ])('when %s', async (_, happens) => {
    controller();
    await cutForLong();
    const before = FakeSocket.made.length;

    happens();
    await seconds(0);
    socket().open();

    expect([FakeSocket.made.length - before, link.contact, sent('set')]).toEqual([1, true, 0]);
  });

  it('when a phone wakes on a dead socket, once it has been silent for 2 s', async () => {
    controller();
    show('hidden');
    await seconds(10);
    silence();

    show('visible');
    await seconds(2.1);

    expect([FakeSocket.made.length, link.contact]).toEqual([2, false]);
  });

  it('but not more than once a second, however often it is pressed', async () => {
    controller();
    await cutForLong();
    const before = FakeSocket.made.length;

    for (let i = 0; i < 30; i++) {
      press(link);
      await seconds(0.1);
      if (socket().readyState === 0) socket().close();
    }

    expect(FakeSocket.made.length - before).toBeLessThanOrEqual(4);
  });

  it('but not while a try is on its way, which a slow network needs its time for', async () => {
    controller();
    await cutForLong();
    press(link);
    await seconds(0);
    const before = FakeSocket.made.length;

    for (let i = 0; i < 9; i++) {
      press(link);
      await seconds(1);
    }

    expect(FakeSocket.made.length - before).toBe(0);
  });

  it('and once more 2 s later when it fails', async () => {
    controller();
    await cutForLong();
    online();
    await seconds(0);
    const before = FakeSocket.made.length;

    socket().close();
    await seconds(1.9);
    const early = FakeSocket.made.length - before;
    await seconds(0.2);

    expect([early, FakeSocket.made.length - before]).toEqual([0, 1]);
  });
});

describe('a window that presents', () => {
  it('asks no more often for having a controller’s page open as well', async () => {
    controller();
    link.own(own);
    const before = sent('ping');

    await seconds(18);

    expect(sent('ping') - before).toBe(0);
  });

  it('keeps its socket and its waits when it goes silent, however the page is shown', async () => {
    controller();
    link.own(own);
    silence();

    online();
    show('visible');
    await seconds(19);

    expect(FakeSocket.made.length).toBe(1);
  });

  it('without a controller’s page is not tried again when the network is back', async () => {
    controller();
    stop();
    link.own(own);
    await cutForLong();
    const before = FakeSocket.made.length;

    online();
    show('visible');
    await seconds(1);

    expect(FakeSocket.made.length - before).toBe(0);
  });

  it('has no contact for its controller’s page as soon as its silent socket is closed from here', async () => {
    controller();
    link.own(own);
    silence();

    await seconds(40);

    expect([socket().readyState, link.contact]).toEqual([2, false]);
  });
});
