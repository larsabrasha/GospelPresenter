import { afterEach, describe, expect, it, vi } from 'vitest';

// The organisation's live socket (live/remote.ts) on a socket made here, under a clock the test moves.
class FakeSocket extends EventTarget {
  static OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  constructor() {
    super();
    FakeSocket.made.push(this);
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as unknown);
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  answer(m: unknown) {
    this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(m) }));
  }
}
vi.stubGlobal('WebSocket', FakeSocket);
vi.stubGlobal('location', { origin: 'http://kyrkan.local' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
const { LIVE_PING_MS, LiveLink } = await import('../src/live/remote.ts');

afterEach(() => {
  FakeSocket.made = [];
  vi.useRealTimers();
});

describe('the live socket', () => {
  it('pings while open, and opens again when no answer comes: a router that lost its state, never closed', async () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    FakeSocket.made[0]!.open();

    await vi.advanceTimersByTimeAsync(2 * LIVE_PING_MS); // the second tick finds it silent past a ping and its answer
    await vi.advanceTimersByTimeAsync(10_000); // past the reconnect's first wait

    expect([FakeSocket.made[0]!.sent, FakeSocket.made.length]).toEqual([[{ type: 'ping' }], 2]);
    link.close();
  });

  it('stays open while the server answers', async () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    const socket = FakeSocket.made[0]!;
    socket.open();

    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(LIVE_PING_MS);
      socket.answer({ type: 'pong' });
    }

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });
});

describe('the first sessions list (ResumeOffer)', () => {
  const frozen = { id: 'S1', ownerOnline: false };

  it('reaches a listener once, and not a list after a reconnect, when another window may have dropped for a moment', async () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    const got: unknown[] = [];
    link.onFirstSessions((sessions) => got.push(sessions));
    FakeSocket.made[0]!.open();
    FakeSocket.made[0]!.answer({ type: 'sessions', sessions: [], online: [], screens: [] });

    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0); // the first reconnect is at once (LIVE-R51)
    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer({ type: 'sessions', sessions: [frozen], online: [], screens: [] });

    expect(got).toEqual([[]]);
    link.close();
  });

  it('hands a listener that comes later the first list, not the newest', () => {
    const link = new LiveLink([]);
    FakeSocket.made[0]!.open();
    FakeSocket.made[0]!.answer({ type: 'sessions', sessions: [], online: [], screens: [] });
    FakeSocket.made[0]!.answer({ type: 'sessions', sessions: [frozen], online: [], screens: [] });
    const got: unknown[] = [];

    link.onFirstSessions((sessions) => got.push(sessions));

    expect(got).toEqual([[]]);
    link.close();
  });
});
