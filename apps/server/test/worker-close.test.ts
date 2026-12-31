// The Worker's sockets, closed by the server whatever can be saved on them (worker-live.ts, worker-viewers.ts), against
// a socket that takes no more than it holds, as the runtime's do.
import { describe, expect, it } from 'vitest';
import type { Accounts } from '../src/global/index.ts';
import type { LiveHub } from '../src/live-hub.ts';
import { armLiveCheck, endLive, isEnded, recheckLive, type LiveAttachment } from '../src/worker-live.ts';
import { WorkerViewers } from '../src/worker-viewers.ts';

/** A hibernatable socket with `kept` on it, with room for `room` characters of JSON; the codes it was closed with. */
function socket(kept: object, room = Infinity) {
  const closed: number[] = [];
  let saved = JSON.stringify(kept);
  const ws = {
    deserializeAttachment: () => JSON.parse(saved) as unknown,
    serializeAttachment: (next: unknown) => {
      const text = JSON.stringify(next);
      if (text.length > room) throw new Error('attachment too large');
      saved = text;
    },
    send: () => undefined,
    close: (code: number) => void closed.push(code),
  } as unknown as WebSocket;
  return { ws, closed };
}

/** A live socket's attachment, from before it had a place for the mark. */
const old = (): Omit<LiveAttachment, 'closed'> => ({ id: 'a', userId: 'bo', role: 'admin', owns: ['S1'], tokenHash: 'hash', checkedAt: 0 });

/** Accounts where no session holds; `asked` counts the questions. */
function noSessions() {
  const asked = { times: 0 };
  const accounts = {
    members: {
      sessionByHash: async () => {
        asked.times++;
        return null;
      },
    },
  } as unknown as Accounts;
  return { accounts, asked };
}

describe('a live socket the Worker closes', () => {
  it('is marked and closed also when it was full before the mark had a place', () => {
    const { ws, closed } = socket(old(), JSON.stringify(old()).length);

    endLive(ws, 4401, 'session-ended');

    expect([closed, isEnded(ws)]).toEqual([[4401], true]);
  });

  it('is closed, and the hub told, also when nothing can be saved on it', async () => {
    const { ws, closed } = socket(old(), 0);
    const gone: number[] = [];

    await recheckLive(ws, noSessions().accounts, 60_000, async (_, code) => void gone.push(code), true);

    expect([closed, gone]).toEqual([[4401], [4401]]);
  });

  it('still says what it owned, for the hub to freeze', () => {
    const { ws } = socket(old());

    endLive(ws, 4401, 'session-ended');

    expect((ws.deserializeAttachment() as LiveAttachment).owns).toEqual(['S1']);
  });

  it('is not checked again, nor waited for by the alarm', async () => {
    const { ws, closed } = socket(old());
    const { accounts, asked } = noSessions();
    const alarms: number[] = [];
    const ctx = { getWebSockets: () => [ws], storage: { setAlarm: async (at: number) => void alarms.push(at) } } as unknown as DurableObjectState;
    endLive(ws, 4401, 'session-ended');

    await recheckLive(ws, accounts, 60_000, async () => undefined, true);
    await armLiveCheck(ctx, 60_000, []);

    expect([closed, asked.times, alarms]).toEqual([[4401], 0, []]);
  });
});

describe('an output’s socket the Worker closes', () => {
  it('is closed also when nothing can be saved on it', () => {
    const { ws, closed } = socket({ displayId: 'D1', viewerId: 'v', code: 'c', screen: true, address: '', at: 0 }, 0);
    const ctx = { getWebSockets: () => [ws], getWebSocketAutoResponseTimestamp: () => null } as unknown as DurableObjectState;
    const live = { restoreViewer: () => undefined, unwatch: () => undefined } as unknown as LiveHub;
    const viewers = new WorkerViewers(ctx, live, { run: async (fn: () => unknown) => fn() } as never, async () => undefined);

    viewers.sweep();

    expect(closed).toEqual([1000]);
  });
});
