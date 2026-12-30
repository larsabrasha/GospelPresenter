import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientErrorReport } from '@gp/core';

// The reports kept until the server takes them (errorQueue.ts), under a clock the test moves and a server made here.
const stored = new Map<string, string>();
const storage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
};
vi.stubGlobal('localStorage', storage);
vi.stubGlobal('location', { origin: 'http://kyrkan.local' });

const { forgetSession, saveSession } = await import('../src/auth/session.ts');
const { sendKeptOnContact, sendReport } = await import('../src/errorQueue.ts');

/** What the server answers, 0 for a network that is away; and the reports that reached it. */
let answer: number | ((n: number) => number) = 200;
let got: ClientErrorReport[] = [];
let asked = 0;
vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
  const status = typeof answer === 'number' ? answer : answer(asked);
  asked++;
  if (!status) throw new TypeError('Failed to fetch');
  got.push(JSON.parse(init.body) as ClientErrorReport);
  return new Response('{}', { status });
});

const DAY = 24 * 60 * 60_000;
const report = (n: number): ClientErrorReport => ({ message: 'TypeError: null-property', stack: `index.js:${n}:1`, where: '/', version: null });
const signIn = (orgId = 'org-1') => saveSession({ token: 't', me: { userId: 'anna', name: 'Anna', role: 'admin', orgId, orgName: 'Lilla Kyrkan' } } as never);
const settled = () => vi.advanceTimersByTimeAsync(0);
/** Which reports the server got, by the line that tells them apart. */
const lines = () => got.map((r) => Number(r.stack!.split(':')[1]));
/** The server is reached again, and the longest wait after it is over. */
const contact = async () => {
  sendKeptOnContact()(true);
  await vi.advanceTimersByTimeAsync(30_000);
};
/** Reports made while the network was away. */
const madeOffline = async (...ns: number[]) => {
  answer = 0;
  for (const n of ns) {
    sendReport(report(n));
    await vi.advanceTimersByTimeAsync(1);
  }
  answer = 200;
};

beforeEach(() => {
  vi.useFakeTimers();
  stored.clear();
  answer = 200;
  got = [];
  asked = 0;
  signIn();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a report', () => {
  it('is sent at once and not kept when the server takes it', async () => {
    sendReport(report(1));
    await settled();

    expect([got, stored.has('gp.errorQueue')]).toEqual([[{ ...report(1), ageMs: 0 }], false]);
  });

  it('made without the network is sent when the server is reached again, with how old it is', async () => {
    await madeOffline(1);
    await vi.advanceTimersByTimeAsync(60_000);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5);

    await contact();

    expect(got).toEqual([{ ...report(1), ageMs: 60_000 + 1 + 15_000 }]);
  });

  it('waits a while after the contact, so many devices do not send at once', async () => {
    await madeOffline(1);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5);

    sendKeptOnContact()(true);
    await vi.advanceTimersByTimeAsync(14_000);

    expect(got).toEqual([]);
  });

  it('is sent once, though the status says connected many times', async () => {
    await madeOffline(1);
    const status = sendKeptOnContact();

    for (let i = 0; i < 5; i++) status(true);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(lines()).toEqual([1]);
  });

  it.each([401, 429, 500, 503])('stays when the server answers %i, and is sent the next time', async (status) => {
    answer = status;
    sendReport(report(1));
    await settled();
    got = [];
    answer = 200;

    await contact();

    expect(lines()).toEqual([1]);
  });

  it.each([400, 403, 404])('is let go when the server answers %i, which it would again', async (status) => {
    answer = status;
    sendReport(report(1));
    await settled();

    expect(stored.has('gp.errorQueue')).toBe(false);
  });

  it('is let go after seven days', async () => {
    await madeOffline(1);
    await vi.advanceTimersByTimeAsync(7 * DAY);

    await contact();

    expect(got).toEqual([]);
  });

  it('is not sent for another organisation than the one it happened in', async () => {
    await madeOffline(1);
    signIn('org-2');

    await contact();

    expect([got, stored.has('gp.errorQueue')]).toEqual([[], false]);
  });

  it('is let go as its user signs out', async () => {
    await madeOffline(1);

    forgetSession();

    expect(stored.size).toBe(0);
  });

  it('is not put back when its user signed out as it was being sent', async () => {
    answer = () => {
      forgetSession();
      return 0;
    };

    sendReport(report(1));
    await settled();

    expect(stored.size).toBe(0);
  });

  it('is not made signed out', async () => {
    forgetSession();

    sendReport(report(1));
    await settled();

    expect([asked, stored.size]).toEqual([0, 0]);
  });
});

describe('the reports kept', () => {
  it('are ten at most, the oldest: the first is most often the cause', async () => {
    await madeOffline(...Array.from({ length: 12 }, (_, i) => i + 1));

    await contact();

    expect(lines()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('stop at the first that is to be tried again, none of them lost', async () => {
    await madeOffline(1, 2, 3);
    asked = 0;
    answer = (n) => (n === 0 ? 200 : 429);
    await contact();
    const first = lines();
    got = [];
    answer = 200;

    await contact();

    expect([first, lines()]).toEqual([[1, 2], [2, 3]]);
  });

  it('are out of the storage while they are sent, so another tab does not send the same', async () => {
    await madeOffline(1);
    let during: string | undefined;
    answer = () => {
      during = stored.get('gp.errorQueue');
      return 200;
    };

    await contact();

    expect(during).toBeUndefined();
  });

  it.each([
    ['no JSON', '{'],
    ['no list', '{"a":1}'],
    ['no reports', JSON.stringify([null, 7, { orgId: 'org-1', at: 1e15, report: { message: 1 } }])],
  ])('that cannot be read are let go, and the next is kept: %s', async (_, text) => {
    stored.set('gp.errorQueue', text);

    await madeOffline(1);

    expect((JSON.parse(stored.get('gp.errorQueue')!) as { report: unknown }[]).map((k) => k.report)).toEqual([report(1)]);
  });
});

describe('without storage', () => {
  it('a report is sent at once, as before there was a queue', async () => {
    const setItem = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    sendReport(report(1));
    await settled();

    setItem.mockRestore();
    expect(lines()).toEqual([1]);
  });
});
