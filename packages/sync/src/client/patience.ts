// How long a request to the server is waited for (spec 06 SYNC-R54, issue 152). One never answered held every later sync
// back until the page was loaded again, as one sync runs at a time. What counts is how long nothing has come through,
// never how long the request takes: a large sync on a slow network goes on for as long as it moves.

interface Limits {
  /** Nothing has come for this long: given up, as a network failure. The same as a call of the sign-in's (auth/api.ts). */
  quietMs: number;
  /** The same once somebody asks for a sync now, or the device has a new connection (`hurry`). */
  hurriedMs: number;
}
const LIMITS: Limits = { quietMs: 30_000, hurriedMs: 5_000 };

/** What is sent and not seen to arrive is given time as on the slowest network there is use for: 4 kB/s. */
const SLOWEST_BYTES_PER_MS = 4;

/** The statuses of an answer that has no body (fetch's "null body status"). */
const NO_BODY = new Set([204, 205, 304]);

/** One request being waited for. */
interface Wait {
  /** Aborts the request once it is given up, with a TimeoutError as `AbortSignal.timeout` does. */
  signal: AbortSignal;
  /** Something came through; `unseen` bytes of the request may still be on their way (none once an answer has begun). */
  heard(unseen?: number): void;
  /** The request is over. */
  done(): void;
}

export class Patience {
  /** Each request waited for: sets how long it may be quiet, counted from when something last came. */
  private waits = new Set<(ms: number) => void>();

  constructor(private limits: Limits = LIMITS) {}

  /** Waits for a request that sends `unseen` bytes without telling how far it has come. */
  wait(unseen: number): Wait {
    const abort = new AbortController();
    let since = 0;
    let sendingMs = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const allow = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        done();
        abort.abort(new DOMException('the server went quiet', 'TimeoutError'));
      }, since + sendingMs + ms - performance.now());
    };
    const done = () => {
      clearTimeout(timer);
      this.waits.delete(allow);
    };
    const heard = (left = 0) => {
      if (!this.waits.has(allow)) return;
      since = performance.now();
      sendingMs = left / SLOWEST_BYTES_PER_MS;
      allow(this.limits.quietMs);
    };
    this.waits.add(allow);
    heard(unseen);
    return { signal: abort.signal, heard, done };
  }

  /** `fetch`, whose answer is waited for as long as more of it comes, to its last byte. */
  fetch: typeof fetch = async (input, init) => {
    const wait = this.wait(init?.body ? new Blob([init.body as BlobPart]).size : 0);
    try {
      const res = await fetch(input, { ...init, signal: wait.signal });
      wait.heard();
      // One without a body by its status is given one by a browser all the same, and no Response can be made with that.
      if (!res.body || NO_BODY.has(res.status)) {
        wait.done();
        return res;
      }
      const heard = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, out) {
          wait.heard();
          out.enqueue(chunk);
        },
        flush: () => wait.done(),
      });
      return new Response(res.body.pipeThrough(heard as never), { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (e) {
      wait.done();
      throw e;
    }
  };

  /** Gives up at once each request that has been quiet for `hurriedMs`, and the others when they have; what comes meanwhile gives one its whole time back. */
  hurry(): void {
    for (const allow of this.waits) allow(this.limits.hurriedMs);
  }
}
