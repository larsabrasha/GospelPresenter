// A server slower to answer than the 5 s a hurried request has (SYNC-R54, issue 152): hurried again and again, each time
// before its last page, a sync would never get done. The real client, driver and limits, on a clock the test moves; the
// server and the poke socket are made up here, as only their times matter.
import { Core } from '@gp/core/core';
import { httpTransport, SyncClient } from '@gp/sync/client';
import { openWaSqlite } from '@gp/sync/wa-sqlite-node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ANSWER_MS = 6_000;
const PAGES = 3;

/** The server: each answer's first byte comes after ANSWER_MS, and a pull has PAGES pages. */
function slowServer() {
  const s = { wholePulls: 0 };
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const { cookie } = JSON.parse(init.body as string) as { cookie: string | null };
    const [round, page] = (cookie ?? '0.0').split('.').map(Number) as [number, number];
    const last = page === PAGES - 1;
    const body = { cookie: last ? `${round + 1}.0` : `${round}.${page + 1}`, more: !last, lastMutationId: 0, clear: false, patch: [], results: [] };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (last) s.wholePulls++;
        resolve(new Response(JSON.stringify(body)));
      }, ANSWER_MS);
      init.signal!.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(init.signal!.reason as Error);
      });
    });
  });
  return s;
}

/** The poke socket, which opens at once and closes when the test says so. */
class FakeSocket extends EventTarget {
  static last: FakeSocket | undefined;
  constructor() {
    super();
    FakeSocket.last = this;
    setTimeout(() => this.dispatchEvent(new Event('open')), 0);
  }
  close() {}
}

describe('a server that is quiet for 6 s before each answer', () => {
  let client: SyncClient;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.stubGlobal('WebSocket', FakeSocket);
    const transport = httpTransport({ baseUrl: 'http://localhost', token: 't' });
    client = await SyncClient.open(await openWaSqlite(), { transport, ctx: { userId: 'u', role: 'user' }, core: new Core() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Lets `seconds` go by, and the database's own work with them. */
  async function pass(seconds: number) {
    for (let i = 0; i < seconds * 2; i++) {
      await vi.advanceTimersByTimeAsync(500);
      await new Promise((r) => setImmediate(r));
    }
  }

  it('still gets a sync of three pages done when somebody asks for one every ten seconds', async () => {
    const server = slowServer();
    void client.requestSync();

    for (let i = 0; i < 6; i++) {
      await pass(10);
      void client.requestSync({ now: true });
    }

    expect(server.wholePulls).toBeGreaterThan(0);
    expect(client.failedRuns).toBeLessThan(2);
  });

  it('still gets a sync of three pages done when the connection falls every eight seconds', async () => {
    const server = slowServer();
    await client.start({ url: 'ws://localhost/api/sync/poke' });

    for (let i = 0; i < 8; i++) {
      await pass(8);
      FakeSocket.last!.dispatchEvent(new Event('close'));
    }

    expect(server.wholePulls).toBeGreaterThan(0);
  });
});
