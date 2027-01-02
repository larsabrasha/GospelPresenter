import { Patience } from './patience.ts';

export interface TransportResponse<T> {
  status: number;
  body: T;
}

export interface Transport {
  post<T>(path: string, body: unknown): Promise<TransportResponse<T>>;
  /** The request under way is wanted done with soon: one the server is quiet about is given up, for a new one (SYNC-R54). */
  hurry?(): void;
}

/** What a request carries: the session's bearer token, and on a desktop host's LAN the paired-device token. */
export interface Credentials {
  token: string;
  device?: string | null;
}

export function authHeaders(c: Credentials): Record<string, string> {
  return { authorization: `Bearer ${c.token}`, ...(c.device ? { 'x-gp-device': c.device } : {}) };
}

/**
 * The same credentials for a WebSocket, which takes no headers from a
 * browser: as subprotocols, so they stay out of URLs and logs. The server
 * answers with `gp.v1`.
 */
export function socketProtocols(c: Credentials): string[] {
  return ['gp.v1', `gp.auth.${c.token}`, ...(c.device ? [`gp.device.${c.device}`] : [])];
}

/**
 * HTTP to the sync server. A network failure throws, and so does a server that goes quiet (`patience`); any HTTP answer
 * resolves, an error's with a null body when it is not JSON (a proxy's own page for a server that is down). A 200 that is
 * not JSON throws: it is not the server's, but a network's that asks to be signed in to.
 */
export function httpTransport(opts: { baseUrl: string; patience?: Patience } & Credentials): Transport {
  const patience = opts.patience ?? new Patience();
  return {
    hurry: () => patience.hurry(),
    async post<T>(path: string, body: unknown) {
      const res = await patience.fetch(opts.baseUrl + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(opts) },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: (await (res.ok ? res.json() : res.json().catch(() => null))) as T };
    },
  };
}
