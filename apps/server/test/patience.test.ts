// How long a request is waited for (SYNC-R54): counted on a clock the test moves, from what last came through.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Patience } from '@gp/sync/client';

const limits = { quietMs: 30_000, hurriedMs: 5_000 };

describe('Patience', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up a request that has been quiet for the whole limit, as a timeout', () => {
    const { signal } = new Patience(limits).wait(0);

    vi.advanceTimersByTime(29_999);
    const before = signal.aborted;
    vi.advanceTimersByTime(1);

    expect([before, signal.aborted, (signal.reason as DOMException).name]).toEqual([false, true, 'TimeoutError']);
  });

  it('starts the limit over each time something comes', () => {
    const wait = new Patience(limits).wait(0);

    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(29_000);
      wait.heard();
    }

    expect(wait.signal.aborted).toBe(false);
  });

  it('gives a request time to be sent on a slow network before its answer is missed', () => {
    const { signal } = new Patience(limits).wait(400_000); // 100 s at 4 kB/s

    vi.advanceTimersByTime(129_000);
    const before = signal.aborted;
    vi.advanceTimersByTime(1_000);

    expect([before, signal.aborted]).toEqual([false, true]);
  });

  it('never gives up a request that is done', () => {
    const wait = new Patience(limits).wait(0);

    wait.done();
    wait.heard();
    vi.advanceTimersByTime(60_000);

    expect(wait.signal.aborted).toBe(false);
  });

  it('in a hurry gives up at once what has been quiet for the shorter limit, and lets the rest have it', () => {
    const patience = new Patience(limits);
    const old = patience.wait(0);
    vi.advanceTimersByTime(6_000);
    const young = patience.wait(0);

    patience.hurry();
    vi.advanceTimersByTime(0);
    const atOnce = [old.signal.aborted, young.signal.aborted];
    vi.advanceTimersByTime(5_000);

    expect([atOnce, young.signal.aborted]).toEqual([[true, false], true]);
  });

  it('in a hurry keeps a request that something still comes of', () => {
    const patience = new Patience(limits);
    const wait = patience.wait(0);

    patience.hurry();
    vi.advanceTimersByTime(4_000);
    wait.heard();
    vi.advanceTimersByTime(29_000);

    expect(wait.signal.aborted).toBe(false);
  });

  it('gives up an answer that stops halfway', async () => {
    const half = new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"more":')) });
    vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => new Response(half.pipeThrough(new TransformStream(), { signal: init.signal! })));

    const res = await new Patience(limits).fetch('http://localhost/api/sync/pull');
    const body = res.json();
    const outcome = expect(body).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(30_000);

    await outcome;
  });

  // A browser gives such an answer a body all the same, which Response then refuses to be made with; Node gives it none.
  it.each([204, 205, 304])('leaves an answer that has no body by its status as it is (%i)', async (status) => {
    const answer = Object.defineProperty(new Response(null, { status }), 'body', { value: new ReadableStream() });
    vi.stubGlobal('fetch', async () => answer);

    const res = await new Patience(limits).fetch('http://localhost/api/media/x');

    expect(res).toBe(answer);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives the answer as it came: its status, its headers and its body', async () => {
    vi.stubGlobal('fetch', async () => new Response('part', { status: 206, headers: { 'content-range': 'bytes 0-3/9' } }));

    const res = await new Patience(limits).fetch('http://localhost/api/media/x');

    expect([res.status, res.headers.get('content-range'), await res.text()]).toEqual([206, 'bytes 0-3/9', 'part']);
  });
});
