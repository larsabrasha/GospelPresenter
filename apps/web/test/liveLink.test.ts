import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIVE_AWAY_MAX_MS, type LiveOwnState } from '@gp/core';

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

describe('how long the presenting window was without the server', () => {
  const own = (sessionId: string, presentationId: string | null = 'P', partIndex = 0) => ({ sessionId, presentationId, pointer: { partIndex } }) as unknown as LiveOwnState;
  /** The times away the newest socket told, one for each report. */
  const told = () => (FakeSocket.made.at(-1)!.sent as { type: string; awayMs?: number }[]).filter((m) => m.type === 'own').map((m) => m.awayMs);
  /** A window presenting S1 with its socket open. */
  const presenting = (state = own('S1')) => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    FakeSocket.made[0]!.open();
    link.own(state);
    return link;
  };

  it('is told with the first report after, and not again', async () => {
    const link = presenting();

    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0); // the first reconnect is at once (LIVE-R51)
    await vi.advanceTimersByTimeAsync(3_000);
    FakeSocket.made[1]!.open();
    link.own(own('S1', 'P', 1));

    expect(told()).toEqual([3_000, undefined]);
    link.close();
  });

  it('is not told by a window that began to present while the server was away already', async () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    FakeSocket.made[0]!.close(); // never opened
    link.own(own('S1'));
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.made[1]!.close(); // nor this one, tried as it presents
    await vi.advanceTimersByTimeAsync(10_000);

    FakeSocket.made.at(-1)!.open();

    expect(told()).toEqual([undefined]);
    link.close();
  });

  it('is not told by a window that began to present after its socket was lost', async () => {
    const link = presenting(own('S1', null));
    FakeSocket.made[0]!.close();
    link.own(own('S1'));
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.made[1]!.close();
    await vi.advanceTimersByTimeAsync(10_000);

    FakeSocket.made.at(-1)!.open();

    expect(told()).toEqual([undefined]);
    link.close();
  });

  it('is counted from the drop, through tries that fail', async () => {
    const link = presenting();

    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.made[1]!.close();
    await vi.advanceTimersByTimeAsync(2_000);
    FakeSocket.made[2]!.close();
    await vi.advanceTimersByTimeAsync(5_000);
    FakeSocket.made[3]!.open();

    expect(told()).toEqual([7_000]);
    link.close();
  });

  it('is counted from the last sign of life when the socket is found lost as the computer wakes', async () => {
    const link = presenting();
    vi.setSystemTime(Date.now() + 45_000); // asleep: no timer ran

    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0);
    FakeSocket.made[1]!.open();

    expect(told()).toEqual([45_000]);
    link.close();
  });

  it('is counted from the last sign of life when the server went silent', async () => {
    const link = presenting();

    await vi.advanceTimersByTimeAsync(2 * LIVE_PING_MS); // closed here, by the second tick
    await vi.advanceTimersByTimeAsync(1);
    FakeSocket.made[1]!.open();

    expect(told()).toEqual([2 * LIVE_PING_MS + 1]);
    link.close();
  });

  it.each([
    ['another presentation began meanwhile', (link: InstanceType<typeof LiveLink>) => link.own(own('S2'))],
    ['the presenting was stopped and begun again', (link: InstanceType<typeof LiveLink>) => (link.own(null), link.own(own('S1')))],
  ])('is not told when %s', async (_, meanwhile) => {
    const link = presenting();
    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0);

    meanwhile(link);
    await vi.advanceTimersByTimeAsync(1_000);
    FakeSocket.made[1]!.open();

    expect(told()).toEqual([undefined]);
    link.close();
  });

  it('is not told of a free kiosk, which shows nothing', async () => {
    const link = presenting(own('S1', null));
    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0);

    FakeSocket.made[1]!.open();

    expect(told()).toEqual([undefined]);
    link.close();
  });

  it('is a day at most, as the server takes no more', async () => {
    const link = presenting();
    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0);

    vi.setSystemTime(Date.now() + 3 * LIVE_AWAY_MAX_MS);
    FakeSocket.made[1]!.open();

    expect(told()).toEqual([LIVE_AWAY_MAX_MS]);
    link.close();
  });
});

describe('a presentation stopped while the server was away (LIVE-R50)', () => {
  const own = (partIndex: number, sessionId = 'S1') =>
    ({ sessionId, presentationId: 'P', pointer: { partIndex }, outputs: ['K1', 'D1'], takeOver: ['D1'] }) as unknown as LiveOwnState;
  const list = (...sessions: { id: string; ownerOnline: boolean; outputs?: { id: string }[] }[]) => ({ type: 'sessions', sessions, online: [], screens: [] });
  const frozen = { id: 'S1', ownerOnline: false };
  const end = { type: 'end', sessionId: 'S1' };
  /** What the newest socket was sent, but for pings. */
  const sent = () => FakeSocket.made.at(-1)!.sent.filter((m) => (m as { type: string }).type !== 'ping');
  /** A window that presents S1, its first slide with the server. */
  const presenting = () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    FakeSocket.made[0]!.open();
    FakeSocket.made[0]!.answer(list());
    link.own(own(0));
    return link;
  };
  const lose = async () => {
    FakeSocket.made.at(-1)!.close();
    await vi.advanceTimersByTimeAsync(0); // the first reconnect is at once (LIVE-R51)
  };

  it('is ended once the server is back and still has it, and only once', async () => {
    const link = presenting();
    await lose();
    link.own(null);

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list(frozen));
    FakeSocket.made[1]!.answer(list(frozen)); // sent before the server took the end

    expect(sent()).toEqual([end]);
    link.close();
  });

  it('is not ended when the window presents again: its report takes the old one’s place', async () => {
    const link = presenting();
    await lose();
    link.own(null);
    link.own(own(2));

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list(frozen));

    expect(sent()).toMatchObject([{ type: 'own', state: own(2) }]);
    link.close();
  });

  it('is left alone when the server has it no more', async () => {
    const link = presenting();
    await lose();
    link.own(null);

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list());

    expect(sent()).toEqual([]);
    link.close();
  });

  it('is ended again when the end went into a socket that was dead already', async () => {
    const link = presenting();
    link.own(null); // sent, but never heard
    await lose();

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list(frozen));

    expect(sent()).toEqual([end]);
    link.close();
  });

  it('is ended through tries that fail and a connection lost before the end was heard', async () => {
    const link = presenting();
    await lose();
    link.own(null);
    await lose();
    await vi.advanceTimersByTimeAsync(10_000);
    FakeSocket.made.at(-1)!.open();
    FakeSocket.made.at(-1)!.answer(list(frozen));
    await lose();

    FakeSocket.made.at(-1)!.open();
    FakeSocket.made.at(-1)!.answer(list(frozen));

    expect(sent()).toEqual([end]);
    link.close();
  });

  it('is taken up as it was and then ended when the server takes the lost socket for open, as it ends a session for its owner only', async () => {
    const link = presenting();
    await lose();
    link.own(own(1)); // a slide the server never got: it must not flash by on the screens
    link.own(null);

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list({ id: 'S1', ownerOnline: true, outputs: [{ id: 'K1' }] }));

    expect(sent()).toEqual([{ type: 'own', state: { ...own(0), outputs: ['K1'], takeOver: [] } }, end]);
    link.close();
  });

  it('is not ended again once the server has ended it, though another window goes on under its id', async () => {
    const link = presenting();
    link.own(null);
    FakeSocket.made[0]!.answer(list());
    await lose();

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list({ id: 'S1', ownerOnline: true, outputs: [] }));

    expect(sent()).toEqual([]);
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
