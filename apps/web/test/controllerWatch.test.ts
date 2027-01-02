import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveOwnState } from '@gp/core';
import { FakeSocket } from './fakeSocket.ts';
import { LiveLink } from '../src/live/remote.ts';

// A controller's page watches its contact with the server while it shows (issue 73): silence is found without a press,
// and no try to reach the server is more than 5 s away, on a socket made here, under a clock the test moves.

const page = { visibilityState: 'visible' };
vi.stubGlobal('document', page);

const socket = () => FakeSocket.made.at(-1)!;
const pings = () => FakeSocket.made.flatMap((s) => s.sent as { type: string }[]).filter((m) => m.type === 'ping').length;
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1_000);
const hide = () => void (page.visibilityState = 'hidden');
const own = { sessionId: 'S2', presentationId: 'Q', pointer: { partIndex: 0, rev: 1 } } as unknown as LiveOwnState;

let stop: () => void;
let link: LiveLink;
/** A controller's page on an open socket, whose server answers until `silence`. */
function controller() {
  link = new LiveLink([]);
  socket().answers = true;
  socket().open();
  stop = link.watch();
}
/** Nothing gets through any more, and nobody is told. */
const silence = () => {
  socket().answers = false;
  socket().lingers = true;
};
/** The network is gone for `n` seconds, in which every try fails at once; from then on one takes `opens` s to open. */
async function cutFor(n: number, opens = 0) {
  FakeSocket.cut = true;
  socket().close();
  await seconds(n);
  FakeSocket.cut = false;
  FakeSocket.opensAfter = opens * 1_000;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  stop();
  link.close();
  FakeSocket.made = [];
  FakeSocket.cut = false;
  FakeSocket.opensAfter = null;
  page.visibilityState = 'visible';
  vi.restoreAllMocks();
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

  it('is no contact within 9 s of a press though a message sent before it came after', async () => {
    controller();
    silence();
    link.command('S1', { itemId: 'A', partIndex: 1, black: false });
    socket().answer({ type: 'sessions', sessions: [], online: [], screens: [] });

    await seconds(9);

    expect(link.contact).toBe(false);
  });

  it('is no contact within 9 s in a window that presents as well', async () => {
    controller();
    link.own(own);
    silence();

    await seconds(9);

    expect(link.contact).toBe(false);
  });

  it('is no contact within 5 s of the page showing again, its socket closed from here meanwhile', async () => {
    controller();
    hide();
    silence();
    await seconds(45);

    page.visibilityState = 'visible';
    await seconds(5);

    expect([socket().readyState, link.contact]).toEqual([2, false]);
  });

  it('has its dead socket opened again within 41 s, though the page asks anew every 5 s', async () => {
    controller();
    socket().answers = false;

    await seconds(41); // the second of the window's own pings finds the first question unanswered

    expect(FakeSocket.made.length).toBe(2);
  });
});

it('a slow network, whose answers take 3.9 s, keeps its contact', async () => {
  controller();
  socket().delay = 3_900;
  const seen = new Set<boolean>();
  link.subscribe(() => seen.add(link.contact));

  await seconds(300);

  expect([[...seen], link.contact, FakeSocket.made.length]).toEqual([[], true, 1]);
});

it.each([
  ['hidden', hide],
  ['no longer open', () => stop()],
])('a controller’s page that is %s asks no more', async (_, otherwise) => {
  controller();
  otherwise();

  await seconds(19); // a window's own ping is after 20 s

  expect(pings()).toBe(0);
});

describe('while the server cannot be reached (LIVE-R51)', () => {
  it.each([3, 20, 22, 24, 300])('a controller’s page is in contact within 5 s of its return after %i s', async (gone) => {
    controller();
    await cutFor(gone);

    await seconds(5.1); // and the time to open

    expect(link.contact).toBe(true);
  });

  it('a page shown again is in contact within 5 s, though the next try of a hidden one is further away', async () => {
    controller();
    hide();
    await cutFor(50);

    page.visibilityState = 'visible';
    await seconds(5.1);

    expect(link.contact).toBe(true);
  });

  it.each([15, 29])('a try that takes %i s to open is let to, and none is made beside it', async (opens) => {
    controller();
    await cutFor(1, opens);
    const before = FakeSocket.made.length;

    await seconds(opens + 2);

    expect([link.contact, FakeSocket.made.length - before]).toEqual([true, 1]);
  });

  it('a controller’s page is in contact within 5 s of giving up a try that got no answer', async () => {
    controller();
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // the longest wait of a window that is no controller
    await cutFor(1, 3600);
    await seconds(2); // the try that gets no answer is made
    FakeSocket.opensAfter = 0;

    await seconds(30 + 5.1);

    expect(link.contact).toBe(true);
  });

  it.each([
    ['a hidden controller’s page', hide],
    ['a window that is no controller', () => stop()],
    ['a window that presents', () => link.own(own)],
  ])('%s keeps the waits of 0, 2, 5, 10 and 30 s', async (_, otherwise) => {
    controller();
    otherwise();

    await cutFor(62);

    expect(FakeSocket.made.length - 1).toBe(5);
  });
});
