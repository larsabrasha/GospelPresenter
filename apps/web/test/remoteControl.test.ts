import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveOwnState } from '@gp/core';
import { FakeSocket } from './fakeSocket.ts';
import { RemoteAudio } from '../src/live/audio.ts';
import { LIVE_PING_MS, LiveLink } from '../src/live/remote.ts';
import { endSession, RemoteControl } from '../src/live/remoteControl.ts';
import { RemoteVideo } from '../src/live/video.ts';

// A controller's presses (spec 04 §2, issue 73): whether each reached the screen, told on a socket made here, under a
// clock the test moves. The computer presents song A, its first part.

/** The sessions with S1's computer showing `partIndex` of song A, its `rev`th slide. */
const showing = (partIndex: number, rev: number) => ({
  type: 'sessions',
  sessions: [{ id: 'S1', presentationId: 'P', ownerOnline: true, remote: true, pointer: { itemId: 'A', partIndex, black: false, overlayId: null, rev } }],
  online: [],
  screens: [],
});
const pong = { type: 'pong' };
const socket = () => FakeSocket.made.at(-1)!;
/** What every socket was sent, by kind. */
const sent = (type: string) => FakeSocket.made.flatMap((s) => s.sent as { type: string }[]).filter((m) => m.type === type);

/** A controller of S1, its page listening, with what it was told of its presses. */
function controlling() {
  vi.useFakeTimers();
  const link = new LiveLink([]);
  socket().open();
  socket().answer(showing(0, 1));
  const told: string[] = [];
  const control = new RemoteControl(link, 'S1', () => told.push('unconfirmed'), () => told.push('not sent'));
  control.subscribe(() => undefined);
  return { link, control, told };
}

afterEach(() => {
  FakeSocket.made = [];
  vi.useRealTimers();
});

describe('a press without contact', () => {
  it('leaves the slide as it is and sends nothing', () => {
    const { control } = controlling();
    socket().close();

    control.set({ partIndex: 1 });

    expect([control.pointer.partIndex, sent('set')]).toEqual([0, []]);
  });

  it('is told each time, at once', () => {
    const { control, told } = controlling();
    socket().close();

    for (const partIndex of [1, 2, 3]) control.set({ partIndex });

    expect(told).toEqual(['not sent', 'not sent', 'not sent']);
  });

  it('is not told once more when 2 s have passed', async () => {
    const { control, told } = controlling();
    socket().close();

    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(2_500);

    expect(told).toEqual(['not sent']);
  });

  it('is not sent when the contact is back', async () => {
    const { link, control } = controlling();
    socket().close();
    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(0); // the first reconnect is at once (LIVE-R51)

    socket().open();
    socket().answer(showing(0, 1));
    await vi.advanceTimersByTimeAsync(5_000);

    expect([FakeSocket.made.length, sent('set'), control.pointer.partIndex]).toEqual([2, [], 0]);
    link.close();
  });
});

describe('a press the computer does not confirm', () => {
  it('is told each time, one after the other', async () => {
    const { control, told } = controlling();

    for (const partIndex of [1, 2]) {
      control.set({ partIndex });
      socket().answer(pong);
      await vi.advanceTimersByTimeAsync(2_000);
    }

    expect(told).toEqual(['unconfirmed', 'unconfirmed']);
  });

  it('is told after 2 s though more presses follow it closer than that', async () => {
    const { control, told } = controlling();

    for (let i = 1; i <= 4; i++) {
      control.set({ partIndex: i });
      socket().answer(pong);
      await vi.advanceTimersByTimeAsync(500);
    }

    expect(told).toEqual(['unconfirmed']);
  });

  it('lets go of its slide after 2 s though the computer moves on by itself meanwhile', async () => {
    const { control } = controlling();
    control.set({ itemId: 'gone', partIndex: 0 });

    for (let i = 1; i <= 3; i++) {
      await vi.advanceTimersByTimeAsync(700);
      socket().answer(showing(i, 1 + i));
    }

    expect(control.pointer).toMatchObject({ itemId: 'A', partIndex: 3 });
  });

  it('leaves the contact as it is while the server answers', async () => {
    const { link, control, told } = controlling();

    control.set({ partIndex: 1 });
    socket().answer(pong);
    await vi.advanceTimersByTimeAsync(3_000);

    expect([link.contact, told]).toEqual([true, ['unconfirmed']]);
  });
});

it('presses closer than 2 s are not told of while the computer answers each late', async () => {
  const { control, told } = controlling();

  // A press every 0.5 s, each answered 1.5 s after it.
  for (let step = 1; step <= 12; step++) {
    if (step <= 9) control.set({ partIndex: step });
    if (step > 3) socket().answer(showing(step - 3, step));
    await vi.advanceTimersByTimeAsync(500);
  }
  await vi.advanceTimersByTimeAsync(3_000);

  expect([told, control.pointer.partIndex]).toEqual([[], 9]);
});

describe('a network gone silent, its socket never closed', () => {
  it('is no contact 2 s after a press', async () => {
    const { link, control } = controlling();

    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(1_999);
    const before = link.contact;
    await vi.advanceTimersByTimeAsync(1);

    expect([before, link.contact]).toEqual([true, false]);
  });

  it('is contact again as soon as the server is heard, and the page is told', async () => {
    const { link, control } = controlling();
    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(2_000);
    const seen: boolean[] = [];
    link.subscribe(() => seen.push(link.contact));

    socket().answer(pong);

    expect([link.contact, seen]).toEqual([true, [true]]);
  });

  it('takes no press, only asks whether the server is there', async () => {
    const { control, told } = controlling();
    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(2_000);
    socket().sent = [];

    control.set({ partIndex: 2 });

    expect([socket().sent, told, control.pointer.partIndex]).toEqual([[{ type: 'ping' }], ['unconfirmed', 'not sent'], 0]);
  });

  it('is not closed for it before the socket is silent for longer than a ping and its answer', async () => {
    const { link, control } = controlling();

    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(LIVE_PING_MS + 5_000);

    expect([FakeSocket.made.length, link.connected]).toEqual([1, true]);
    link.close();
  });

  it('is contact again on a new socket', async () => {
    const { link, control } = controlling();
    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(2_000);
    socket().close();
    await vi.advanceTimersByTimeAsync(0);

    socket().open();

    expect(link.contact).toBe(true);
    link.close();
  });

  it('is no contact at once when the socket is found closing', () => {
    const { link, control, told } = controlling();
    socket().readyState = 2; // closed here, its end not heard yet

    control.set({ partIndex: 1 });

    expect([link.contact, told, control.pointer.partIndex]).toEqual([false, ['not sent'], 0]);
  });
});

describe('the controller’s other commands without contact', () => {
  it('sound is told and not sent', () => {
    const { link } = controlling();
    const notSent = vi.fn();
    socket().close();

    new RemoteAudio(link, 'S1', notSent).command({ action: 'play', itemId: 'L' });

    expect([notSent.mock.calls.length, sent('audio')]).toEqual([1, []]);
  });

  it('video is told and not sent', () => {
    const { link } = controlling();
    const notSent = vi.fn();
    socket().close();

    new RemoteVideo(link, 'S1', notSent).command({ action: 'play', itemId: 'V' });

    expect([notSent.mock.calls.length, sent('video')]).toEqual([1, []]);
  });

  it('Avsluta answers that it was not sent', () => {
    const { link } = controlling();
    socket().close();

    const ended = link.endControlled('S1');

    expect([ended, sent('end')]).toEqual([false, []]);
  });

  it('Avsluta answers that it was sent while there is contact', () => {
    const { link } = controlling();

    const ended = link.endControlled('S1');

    expect([ended, sent('end')]).toEqual([true, [{ type: 'end', sessionId: 'S1' }]]);
  });
});

describe('Avsluta from the controller’s page', () => {
  /** Avsluta pressed, and what it came to. */
  const ending = () => {
    const { link } = controlling();
    const told: string[] = [];
    const end = () => endSession(link, 'S1', { ended: () => told.push('ended'), unconfirmed: () => told.push('unconfirmed'), notSent: () => told.push('not sent') });
    return { end, told };
  };
  const free = () => {
    const list = showing(0, 2);
    return { ...list, sessions: list.sessions.map((s) => ({ ...s, presentationId: null })) };
  };

  it('is ended first when the server’s list says so', () => {
    const { end, told } = ending();

    end();
    socket().answer(showing(0, 1));
    const before = [...told];
    socket().answer(free());

    expect([before, told]).toEqual([[], ['ended']]);
  });

  it('is told after 2 s when nothing came, and not ended by what comes later', async () => {
    const { end, told } = ending();

    end();
    await vi.advanceTimersByTimeAsync(2_000);
    socket().answer(free());

    expect(told).toEqual(['unconfirmed']);
  });

  it('is told at once without contact', () => {
    const { end, told } = ending();
    socket().close();

    end();

    expect(told).toEqual(['not sent']);
  });
});

describe('the session this window presents itself', () => {
  const own = (rev: number) => ({ sessionId: 'S2', presentationId: 'Q', pointer: { partIndex: rev, rev } }) as unknown as LiveOwnState;

  it('is reported and ended without asking whether the server is there', () => {
    const { link } = controlling();

    link.own(own(1));
    link.own(null);

    expect(socket().sent).toEqual([{ type: 'own', state: own(1) }, { type: 'end', sessionId: 'S2' }]);
  });

  it('is reported and ended though a press found the network silent', async () => {
    const { link, control } = controlling();
    control.set({ partIndex: 1 });
    await vi.advanceTimersByTimeAsync(2_000);
    socket().sent = [];

    link.own(own(1));
    link.own(null);

    expect(socket().sent).toEqual([{ type: 'own', state: own(1) }, { type: 'end', sessionId: 'S2' }]);
  });
});
