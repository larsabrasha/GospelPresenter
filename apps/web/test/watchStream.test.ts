import { describe, expect, it } from 'vitest';
import type { WatchEvent } from '@gp/core';
import { followStream, STREAM_SILENT_MS, type StreamSource } from '../src/live/watchStream.ts';

class FakeSource implements StreamSource {
  readyState = 0;
  closed = false;
  private listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
  fire(type: string, data?: WatchEvent) {
    for (const fn of this.listeners.get(type) ?? []) fn({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

function setup(status: () => number | null, now?: () => number, retryWhenFull?: boolean) {
  const sources: FakeSource[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  /** The silence checks, apart from the reconnects' waits. */
  const checks: (() => void)[] = [];
  const events: WatchEvent[] = [];
  let notFound = 0;
  const stop = followStream(
    '/api/watch/abcdefg/stream?v=0123456789abcdef',
    { event: (e) => events.push(e), notFound: () => notFound++, retryWhenFull },
    {
      open: () => {
        const s = new FakeSource();
        sources.push(s);
        return s;
      },
      exists: async () => status(),
      later: (fn, ms) => (ms === STREAM_SILENT_MS / 3 ? checks.push(fn) : timers.push({ fn, ms })),
      now,
    },
  );
  return { sources, timers, checks, events, stop, notFound: () => notFound };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('following a public output', () => {
  it('reconnects itself after the browser gave up on an error answer, with the LIVE-R51 backoff', async () => {
    const t = setup(() => 200);
    const first = t.sources[0]!;
    first.readyState = 2; // a 502: EventSource does not try again
    first.fire('error');
    await tick();
    expect(t.timers.map((x) => x.ms)).toEqual([0]);
    t.timers.shift()!.fn();
    expect(t.sources).toHaveLength(2);
    t.sources[1]!.readyState = 2;
    t.sources[1]!.fire('error');
    await tick();
    expect(t.timers.map((x) => x.ms)).toEqual([2000]);
    // Once it is up again, the next failure starts the backoff over.
    t.timers.shift()!.fn();
    t.sources[2]!.fire('open');
    t.sources[2]!.readyState = 2;
    t.sources[2]!.fire('error');
    await tick();
    expect(t.timers.map((x) => x.ms)).toEqual([0]);
  });

  it('leaves a network error to the browser, which retries by itself', async () => {
    const t = setup(() => null);
    t.sources[0]!.readyState = 0; // connecting again
    t.sources[0]!.fire('error');
    await tick();
    expect(t.timers).toEqual([]);
    expect(t.sources).toHaveLength(1);
    expect(t.sources[0]!.closed).toBe(false);
  });

  it('stops for good when the code does not exist, or no longer does', async () => {
    const t = setup(() => 404);
    t.sources[0]!.fire('error');
    await tick();
    expect(t.notFound()).toBe(1);
    expect(t.sources[0]!.closed).toBe(true);
    expect(t.timers).toEqual([]);
  });

  it('passes events on, and stops when the output is full', () => {
    const t = setup(() => 200);
    t.sources[0]!.fire('slide', { type: 'slide', slide: { kind: 'song', text: 'A', verses: null, image: null, credits: null, themeId: 'classic', overlay: null } });
    t.sources[0]!.fire('full', { type: 'full' });
    expect(t.events.map((e) => e.type)).toEqual(['slide', 'full']);
    expect(t.sources[0]!.closed).toBe(true);
  });
});

describe('following a screen', () => {
  it('asks again after a wait that grows each time it is told the output is full, rather than stopping', () => {
    const t = setup(() => 200, undefined, true);
    t.sources[0]!.fire('full', { type: 'full' });
    t.timers.shift()!.fn();

    t.sources[1]!.fire('full', { type: 'full' });

    expect([t.sources[0]!.closed, t.sources.length, t.timers.map((x) => x.ms)]).toEqual([true, 2, [40_000]]);
  });
});

describe('a stream that goes silent', () => {
  /** A stream on a clock the test sets; `at` moves it and runs the silence check. */
  function silent() {
    let now = 0;
    const t = setup(() => 200, () => now);
    const check = () => t.checks.at(-1)!();
    return { ...t, at: (ms: number) => ((now = ms), check()) };
  }

  it('is opened again when nothing, not even a ping, came for longer than the pings allow: a router that lost its state', () => {
    const t = silent();

    t.at(STREAM_SILENT_MS + 1);

    expect([t.sources.length, t.sources[0]!.closed]).toEqual([2, true]);
  });

  it('is left open while the server pings it', () => {
    const t = silent();
    t.at(STREAM_SILENT_MS - 1);
    t.sources[0]!.fire('ping');

    t.at(2 * STREAM_SILENT_MS - 2);

    expect(t.sources.length).toBe(1);
  });
});
