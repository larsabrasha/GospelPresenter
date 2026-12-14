import { describe, expect, it } from 'vitest';
import { LIVE_PING, LIVE_PONG, STREAM_PING_MS, STREAM_SILENT_MS, type WatchEvent } from '@gp/core';
import { followStream, type StreamSocket } from '../src/live/watchStream.ts';

class FakeSocket implements StreamSocket {
  readyState = 0;
  closed = false;
  sent: string[] = [];
  private listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.fire('open');
  }
  /** An event from the server, or the pong, as text. */
  receive(data: WatchEvent | string) {
    this.fire('message', typeof data === 'string' ? data : JSON.stringify(data));
  }
  /** The socket closed: by the server, the network, or a refused upgrade. */
  drop() {
    this.readyState = 3;
    this.fire('close');
  }
  private fire(type: string, data = '') {
    for (const fn of this.listeners.get(type) ?? []) fn({ data } as MessageEvent<string>);
  }
}

function setup(status: () => number | null, now?: () => number, retryWhenFull?: boolean) {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  /** The ping-time checks, apart from the reconnects' waits. */
  const checks: (() => void)[] = [];
  const events: WatchEvent[] = [];
  let notFound = 0;
  const stop = followStream(
    '/api/watch/abcdefg/socket?v=0123456789abcdef',
    { event: (e) => events.push(e), notFound: () => notFound++, retryWhenFull },
    {
      open: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      exists: async () => status(),
      later: (fn, ms) => (ms === STREAM_PING_MS ? checks.push(fn) : timers.push({ fn, ms })),
      now,
    },
  );
  return { sockets, timers, checks, events, stop, notFound: () => notFound };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const slide: WatchEvent = { type: 'slide', slide: { kind: 'song', text: 'A', verses: null, image: null, credits: null, themeId: 'classic', overlay: null } };

describe('following a public output', () => {
  it('opens the socket again after it closed, with the LIVE-R51 backoff', async () => {
    const t = setup(() => 200);
    t.sockets[0]!.drop();
    await tick();
    t.timers.shift()!.fn();
    t.sockets[1]!.drop();
    await tick();

    expect([t.sockets.length, t.timers.map((x) => x.ms)]).toEqual([2, [2000]]);
  });

  it('starts the backoff over once a socket was open', async () => {
    const t = setup(() => 200);
    t.sockets[0]!.drop();
    await tick();
    t.timers.shift()!.fn();
    t.sockets[1]!.open();

    t.sockets[1]!.drop();
    await tick();

    expect(t.timers.map((x) => x.ms)).toEqual([0]);
  });

  it('tries every 3 s while the server cannot be reached, as EventSource did, to be back soon after its host', async () => {
    const t = setup(() => null);
    t.sockets[0]!.drop();
    await tick();
    t.timers.shift()!.fn();

    t.sockets[1]!.drop();
    await tick();

    expect([t.notFound(), t.timers.map((x) => x.ms)]).toEqual([0, [3000]]);
  });

  it('stops for good when the code does not exist, or no longer does', async () => {
    const t = setup(() => 404);

    t.sockets[0]!.drop();
    await tick();

    expect([t.notFound(), t.timers]).toEqual([1, []]);
  });

  it('passes events on, and stops when the output is full', () => {
    const t = setup(() => 200);
    t.sockets[0]!.open();

    t.sockets[0]!.receive(slide);
    t.sockets[0]!.receive({ type: 'full' });

    expect([t.events.map((e) => e.type), t.sockets[0]!.closed]).toEqual([['slide', 'full'], true]);
  });

  it('takes the socket for closed when the server says it is closing it, without waiting for the close', async () => {
    const t = setup(() => 200);
    t.sockets[0]!.open();

    t.sockets[0]!.receive({ type: 'bye' });
    await tick();

    expect([t.events, t.sockets[0]!.closed, t.timers.map((x) => x.ms)]).toEqual([[], true, [0]]);
  });

  it('passes no pong on as an event', () => {
    const t = setup(() => 200);
    t.sockets[0]!.open();

    t.sockets[0]!.receive(LIVE_PONG);

    expect(t.events).toEqual([]);
  });
});

describe('following a screen', () => {
  it('asks again after a wait that grows each time it is told the output is full, rather than stopping', () => {
    const t = setup(() => 200, undefined, true);
    t.sockets[0]!.receive({ type: 'full' });
    t.timers.shift()!.fn();

    t.sockets[1]!.receive({ type: 'full' });

    expect([t.sockets[0]!.closed, t.sockets.length, t.timers.map((x) => x.ms)]).toEqual([true, 2, [40_000]]);
  });
});

describe('the pings', () => {
  /** A socket on a clock the test sets; `at` moves it and runs the check that is due then. */
  function clocked() {
    let now = 0;
    const t = setup(() => 200, () => now);
    const check = () => t.checks.at(-1)!();
    return { ...t, at: (ms: number) => ((now = ms), check()) };
  }

  it('pings an open socket at every ping time', () => {
    const t = clocked();
    t.sockets[0]!.open();

    t.at(STREAM_PING_MS);

    expect(t.sockets[0]!.sent).toEqual([LIVE_PING]);
  });

  it('opens the socket again when nothing, not even a pong, came for longer than the pings allow: a router that lost its state', () => {
    const t = clocked();
    t.sockets[0]!.open();

    t.at(STREAM_SILENT_MS + 1);

    expect([t.sockets.length, t.sockets[0]!.closed]).toEqual([2, true]);
  });

  it('leaves the socket open while the pongs come', () => {
    const t = clocked();
    t.sockets[0]!.open();
    t.at(STREAM_SILENT_MS - 1);
    t.sockets[0]!.receive(LIVE_PONG);

    t.at(2 * STREAM_SILENT_MS - 2);

    expect(t.sockets.length).toBe(1);
  });
});
