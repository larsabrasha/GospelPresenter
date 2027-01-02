// A file's upload goes on for as long as it moves, and is given up when it stops (SYNC-R54): against an XMLHttpRequest and
// a clock the test moves. The browser's own is in apps/desktop/e2e/sync-quiet.spec.ts.
import { Patience } from '@gp/sync/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { upload } from '../src/db/upload.ts';

class FakeRequest extends EventTarget {
  static last: FakeRequest;
  upload = new EventTarget();
  status = 0;
  aborted = false;
  headers: Record<string, string> = {};
  constructor() {
    super();
    FakeRequest.last = this;
  }
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send() {}
  abort() {
    this.aborted = true;
  }
}

const MB = 1024 * 1024;

describe('upload', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** An upload of `bytes` under way, and what has come of it: its status, or its error's name. */
  function start(bytes: number) {
    const outcome: unknown[] = [];
    void upload(new Patience(), '/api/media/x', { authorization: 'Bearer t' }, new Blob([new Uint8Array(bytes)])).then(
      (status) => outcome.push(status),
      (e: Error) => outcome.push(e.name),
    );
    return { xhr: FakeRequest.last, outcome };
  }

  it("gives the answer's status", async () => {
    const { xhr, outcome } = start(10);

    xhr.status = 413;
    xhr.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(0);

    expect([outcome, xhr.headers]).toEqual([[413], { authorization: 'Bearer t' }]);
  });

  it('goes on past every limit while more of a large file is sent', async () => {
    const { xhr, outcome } = start(5 * MB);

    for (let minute = 0; minute < 20; minute++) {
      await vi.advanceTimersByTimeAsync(60_000);
      xhr.upload.dispatchEvent(new Event('progress'));
    }

    expect([outcome, xhr.aborted]).toEqual([[], false]);
  });

  it('is given two minutes more for what the computer itself still holds of a file all handed over', async () => {
    const { xhr, outcome } = start(3 * MB);
    xhr.upload.dispatchEvent(new Event('progress'));

    await vi.advanceTimersByTimeAsync(120_000);

    expect([outcome, xhr.aborted]).toEqual([[], false]);
  });

  it('is given up within five minutes once a large file stops halfway', async () => {
    const { xhr, outcome } = start(50 * MB);
    xhr.upload.dispatchEvent(new Event('progress'));

    await vi.advanceTimersByTimeAsync(300_000);

    expect([outcome, xhr.aborted]).toEqual([['TimeoutError'], true]);
  });

  it('fails as the network does when the connection breaks', async () => {
    const { xhr, outcome } = start(10);

    xhr.dispatchEvent(new Event('error'));
    await vi.advanceTimersByTimeAsync(0);

    expect(outcome).toEqual(['TypeError']);
  });
});
