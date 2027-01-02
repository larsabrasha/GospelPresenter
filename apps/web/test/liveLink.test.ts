import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIVE_AWAY_MAX_MS, type LiveOwnState } from '@gp/core';
import { FakeSocket } from './fakeSocket.ts';
import { LIVE_PING_MS, LiveLink } from '../src/live/remote.ts';

// The organisation's live socket (live/remote.ts) on a socket made here, under a clock the test moves.

const MINUTE = 60_000;

afterEach(() => {
  FakeSocket.made = [];
  vi.restoreAllMocks();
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

describe('the live socket of a window whose timers stood still or ran late (issue 169)', () => {
  /** A window on an open socket whose server answers, after `delay` ms. */
  const answered = (delay = 0) => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    Object.assign(FakeSocket.made[0]!, { answers: true, delay });
    FakeSocket.made[0]!.open();
    return link;
  };
  /** A tab out of sight: the browser runs its intervals once a minute. */
  const outOfSight = () => {
    vi.useFakeTimers();
    const every = globalThis.setInterval;
    vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms: number) => every(fn, Math.max(ms, MINUTE))) as typeof setInterval);
    const link = new LiveLink([]);
    FakeSocket.made[0]!.answers = true;
    FakeSocket.made[0]!.open();
    return link;
  };
  const asleep = (ms: number) => void vi.setSystemTime(Date.now() + ms); // no timer runs

  it('stays open in a tab out of sight while the server answers', async () => {
    const link = outOfSight();

    await vi.advanceTimersByTimeAsync(60 * MINUTE);

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });

  it('is opened again within 2 minutes in a tab out of sight when no answer comes', async () => {
    const link = outOfSight();
    await vi.advanceTimersByTimeAsync(5 * MINUTE);

    FakeSocket.made[0]!.answers = false;
    await vi.advanceTimersByTimeAsync(2 * MINUTE + 1);

    expect(FakeSocket.made.length).toBe(2);
    link.close();
  });

  it('stays open after the computer slept while the server answers', async () => {
    const link = answered();
    asleep(8 * 60 * MINUTE);

    await vi.advanceTimersByTimeAsync(3 * LIVE_PING_MS);

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });

  it('stays open when a controller asked just before the ping after the computer slept, and the answer is on its way', async () => {
    const link = answered(300);
    await vi.advanceTimersByTimeAsync(LIVE_PING_MS - 100);
    asleep(8 * 60 * MINUTE);

    link.command('S1', { itemId: 'A', partIndex: 1, black: false });
    await vi.advanceTimersByTimeAsync(LIVE_PING_MS);

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });

  it('is opened again within 40 s after the computer slept when no answer comes', async () => {
    const link = answered();
    FakeSocket.made[0]!.answers = false;
    asleep(8 * 60 * MINUTE);

    await vi.advanceTimersByTimeAsync(2 * LIVE_PING_MS + 1);

    expect(FakeSocket.made.length).toBe(2);
    link.close();
  });
});

describe('a try to open the live socket that gets no answer (LIVE-R51, issue 169)', () => {
  /** In which second each socket was made, from the first one on. */
  const madeAt = async (seconds: number) => {
    const at: number[] = [];
    for (let s = 0; s <= seconds; s++) {
      while (at.length < FakeSocket.made.length) at.push(Math.max(0, s - 1));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    return at;
  };
  /** A window whose tries nothing answers, closed by the browser long after they are given up, if at all. */
  const unanswered = (random = 0) => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(random);
    const link = new LiveLink([]);
    FakeSocket.made[0]!.lingers = true;
    return link;
  };

  it('is given up after 30 s, and not before', async () => {
    const link = unanswered();

    await vi.advanceTimersByTimeAsync(29_999);
    const before = FakeSocket.made[0]!.readyState;
    await vi.advanceTimersByTimeAsync(1);

    expect([before, FakeSocket.made[0]!.readyState]).toEqual([0, 2]);
    link.close();
  });

  it('is followed by others, after the waits of 0, 2, 5, 10 and 30 s, until one is answered', async () => {
    const link = unanswered();

    expect(await madeAt(240)).toEqual([0, 30, 62, 97, 137, 197]);
    link.close();
  });

  it('is left alone when it opens within the 30 s', async () => {
    const link = unanswered();
    await vi.advanceTimersByTimeAsync(29_000);
    FakeSocket.made[0]!.answers = true;
    FakeSocket.made[0]!.open();

    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });

  it('never becomes a second connection, whatever comes from it once it is given up', async () => {
    const link = unanswered();
    await vi.advanceTimersByTimeAsync(30_001);
    const [late, next] = FakeSocket.made as [FakeSocket, FakeSocket];
    Object.assign(next, { answers: true });
    next.open();

    late.open();
    late.answer({ type: 'sessions', sessions: [{ id: 'S1' }], online: [], screens: [] });
    late.lingers = false;
    late.close();
    await vi.advanceTimersByTimeAsync(MINUTE);

    expect([late.sent, link.sessions, link.connected, FakeSocket.made.length]).toEqual([[], [], true, 2]);
    link.close();
  });

  it('is not made again by a window that closed', async () => {
    const link = unanswered();
    link.close();

    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    expect(FakeSocket.made.length).toBe(1);
  });

  it('is made again by many windows spread over 15 s, not in the same second', async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => ((n++ % 30) + 0.5) / 30);
    const links = Array.from({ length: 30 }, () => new LiveLink([]));
    for (const s of FakeSocket.made) s.lingers = true;

    const again = (await madeAt(46)).slice(30);

    const most = Math.max(...again.map((s) => again.filter((x) => x === s).length));
    expect([again.length, most]).toEqual([30, 2]);
    for (const link of links) link.close();
  });

  it('leaves the presenting window to report its whole state on the next one, with how long it was away', async () => {
    const link = unanswered();
    const state = { sessionId: 'S1', presentationId: 'P', pointer: { partIndex: 3 } } as unknown as LiveOwnState;
    FakeSocket.made[0]!.open();
    link.own(state);
    FakeSocket.made[0]!.lingers = false;
    FakeSocket.made[0]!.close();
    await vi.advanceTimersByTimeAsync(0); // the first reconnect is at once, and gets no answer
    await vi.advanceTimersByTimeAsync(32_000);

    FakeSocket.made[2]!.open();

    expect(FakeSocket.made[2]!.sent).toEqual([{ type: 'own', state, awayMs: 32_000 }]);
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
  const own = (rev: number) => ({ sessionId: 'S1', presentationId: 'P', pointer: { partIndex: rev, rev }, outputs: ['K1'], takeOver: [] }) as unknown as LiveOwnState;
  const list = (...sessions: { id: string; ownerOnline: boolean; pointer: { rev: number } }[]) => ({ type: 'sessions', sessions, online: [], screens: [] });
  const frozen = { id: 'S1', ownerOnline: false, pointer: { rev: 1 } };
  const end = { type: 'end', sessionId: 'S1' };
  /** What the newest socket was sent, but for pings. */
  const sent = () => FakeSocket.made.at(-1)!.sent.filter((m) => (m as { type: string }).type !== 'ping');
  /** A window that presents S1, its first slide with the server. */
  const presenting = () => {
    vi.useFakeTimers();
    const link = new LiveLink([]);
    FakeSocket.made[0]!.open();
    link.own(own(1));
    FakeSocket.made[0]!.answer(list({ ...frozen, ownerOnline: true }));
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

  it('is ended though its last slides never reached the server', async () => {
    const link = presenting();
    link.own(own(2)); // into a socket that was dead already
    await lose();
    link.own(own(3));
    link.own(null);

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list(frozen));

    expect(sent()).toEqual([end]);
    link.close();
  });

  it('is not ended again once the server has ended it, though another window goes on under its id', async () => {
    const link = presenting();
    link.own(null);
    FakeSocket.made[0]!.answer(list());
    await lose();

    FakeSocket.made[1]!.open();
    FakeSocket.made[1]!.answer(list(frozen));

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
