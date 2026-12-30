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
let { sendKeptOnContact, sendReport } = await import('../src/errorQueue.ts');

/** What the server answers, 0 for a network that is away; and the reports that reached it. */
let answer: number | ((n: number) => number) = 200;
let got: ClientErrorReport[] = [];
let asked = 0;
/** A network that neither answers nor fails until the test says so. */
let hang: Promise<never> | null = null;
vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
  if (hang) await hang;
  const status = typeof answer === 'number' ? answer : answer(asked);
  asked++;
  if (!status) throw new TypeError('Failed to fetch');
  got.push(JSON.parse(init.body) as ClientErrorReport);
  return new Response('{}', { status });
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const report = (n: number): ClientErrorReport => ({ message: 'TypeError: null-property', stack: `index.js:${n}:1`, where: '/', version: null });
const signIn = (orgId = 'org-1', userId = 'anna') => saveSession({ token: 't', me: { userId, name: 'Anna', role: 'admin', orgId, orgName: 'Lilla Kyrkan' } } as never);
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

beforeEach(async () => {
  // A page just loaded each time: what it knows of earlier tries is its own.
  vi.resetModules();
  ({ sendKeptOnContact, sendReport } = await import('../src/errorQueue.ts'));
  vi.useFakeTimers();
  stored.clear();
  answer = 200;
  got = [];
  asked = 0;
  hang = null;
  vi.stubGlobal('navigator', {}); // as over http, where no tab can tell what another does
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
    await vi.advanceTimersByTimeAsync(30_000); // less than the minute after which it is tried by itself
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5);

    await contact();

    expect(got).toEqual([{ ...report(1), ageMs: 30_000 + 1 + 15_000 }]);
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
    answer = 0;
    await vi.advanceTimersByTimeAsync(7 * DAY);
    answer = 200;

    await contact();

    expect(got).toEqual([]);
  });

  it('is not sent for another organisation than the one it happened in', async () => {
    await madeOffline(1);
    signIn('org-2');

    await contact();

    expect([got, stored.has('gp.errorQueue')]).toEqual([[], false]);
  });

  /** A report whose sending neither ends nor fails until the test says so (`fail`). */
  const hanging = async () => {
    let fail: (e: Error) => void = () => undefined;
    hang = new Promise<never>((_, reject) => (fail = reject));
    sendReport(report(1));
    await settled();
    hang = null;
    return () => fail(new TypeError('Failed to fetch'));
  };

  it('is kept while it is sent, so an app closed meanwhile sends it the next time', async () => {
    await hanging();

    expect((JSON.parse(stored.get('gp.errorQueue')!) as { report: unknown }[]).map((k) => k.report)).toEqual([report(1)]);
  });

  it('is sent soon after a try that hung as the server was reached again, however many failed before', async () => {
    answer = 0;
    const status = sendKeptOnContact();
    sendReport(report(1));
    await vi.advanceTimersByTimeAsync(2 * 60 * MINUTE);
    const fail = await hanging();
    answer = 200;
    status(true);
    await vi.advanceTimersByTimeAsync(30_000);

    fail();
    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    expect(lines()).toEqual([1, 1]); // the first and the one that hung, alike here
  });

  it('is tried again by itself after a while when the server failed once and is still connected', async () => {
    answer = (n) => (n === 0 ? 503 : 200);
    sendReport(report(1));
    await settled();
    got = [];

    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    expect([lines(), stored.has('gp.errorQueue')]).toEqual([[1], false]);
  });

  it('is tried less and less often by a server that goes on failing', async () => {
    answer = 503;
    sendReport(report(1));
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    const first = asked;
    asked = 0;

    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);

    expect(first).toBeLessThanOrEqual(5);
    expect(asked).toBeLessThanOrEqual(50); // every half an hour at most
    expect(asked).toBeGreaterThanOrEqual(24);
  });

  /** The session has ended on the server, one report waits, and the user presses "Logga in igen". */
  const signedOutByServer = async () => {
    answer = 401;
    sendReport(report(1));
    await settled();
    got = [];
    answer = 200;
    forgetSession({ keepReports: true });
  };

  it('is sent when the same user signs in again after the session ended', async () => {
    await signedOutByServer();
    signIn();

    await contact();

    expect(lines()).toEqual([1]);
  });

  it.each([
    ['another user', 'org-1', 'bo'],
    ['the same user in another organisation', 'org-2', 'anna'],
  ])('is let go when it is %s who signs in then', async (_, orgId, userId) => {
    await signedOutByServer();
    signIn(orgId, userId);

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

  it('are left to the tab that is sending them, where the browser can tell, and looked for again later', async () => {
    await madeOffline(1);
    let busy = true;
    vi.stubGlobal('navigator', { locks: { request: async (_: string, __: unknown, fn: (lock: object | null) => unknown) => fn(busy ? null : {}) } });
    await contact();
    const meanwhile = lines();
    busy = false; // the other tab is done, or closed

    await vi.advanceTimersByTimeAsync(2 * MINUTE);

    expect([meanwhile, lines()]).toEqual([[], [1]]);
  });

  it('made while others are being sent are sent with them', async () => {
    answer = () => {
      if (asked === 0) sendReport(report(2));
      return 200;
    };

    sendReport(report(1));
    await settled();

    expect([lines(), stored.has('gp.errorQueue')]).toEqual([[1, 2], false]);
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
