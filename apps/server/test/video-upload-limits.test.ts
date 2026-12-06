// The upload of a video in parts against a stub storage (docs/media-and-files.md, "Video"): two writes of one part at
// once, and the cap on unfinished uploads an organisation holds.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { mediaKey, sha256HexBytes, VIDEO_LIMITS } from '@gp/core';
import { PokeCoalescer, SerialQueue } from '@gp/sync/server';
import type { Org } from '../src/app.ts';
import { memoryStorage, type MediaStorage } from '../src/media.ts';
import { nodeOrgStore, openSqlite } from '../src/node.ts';
import { videoRoutes } from '../src/video-routes.ts';

const video = new Uint8Array(readFileSync(new URL('../../../packages/core/test/fixtures/h264.mp4', import.meta.url)));
const ORG = 'org-1';
const DAY_MS = 24 * 60 * 60 * 1000;

/** A promise and its resolve, to hold a stub's write until the test lets it go. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((r) => (open = r));
  return { open, opened };
}

let dir: string;
let file: ReturnType<typeof openSqlite>;
let org: Org;

/** The video routes over the organisation's store and `media`, for a member who may upload. */
function routes(media: MediaStorage) {
  const caller = { orgId: ORG, sessionId: 's', ctx: { userId: 'anna', role: 'user' as const }, signedInAt: 0, paired: false };
  return new Hono().route('/', videoRoutes(async () => ({ caller, org }), { media, playTokens: null }));
}

const start = (app: Hono, hash: string, size: number) =>
  app.request(`/api/media/${hash}/upload`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size }) });
const put = (app: Hono, hash: string, part: number, bytes: Uint8Array) => app.request(`/api/media/${hash}/upload/${part}`, { method: 'PUT', body: bytes as BodyInit });
const answer = async (res: Response | Promise<Response>) => {
  const r = await res;
  return { status: r.status, body: (await r.json()) as { error?: string; received?: number } };
};
const hashOf = (n: number) => n.toString(16).padStart(64, '0');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gp-video-'));
  file = openSqlite(join(dir, 'org.sqlite'), 'better-sqlite3');
  org = { store: nodeOrgStore(file), queue: new SerialQueue(), poke: new PokeCoalescer(() => {}) };
});
afterEach(() => {
  file.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('two writes of one part at once', () => {
  it('refuses the second while the first is written, so the stored bytes are the ones the hash counted', async () => {
    const other = video.slice();
    other[other.length - 100]! ^= 0xff; // another byte in the moov's tail: the same size, another hash
    const media = memoryStorage();
    const firstWriting = gate();
    const letFirstGo = gate();
    const firstWritten = gate();
    const secondWriting = gate();
    const putPart = media.putPart.bind(media);
    // The first write waits until the test lets it go; the second, if it is let in, ends after it, as a slower disk write would.
    media.putPart = async (key, id, part, offset, bytes) => {
      const first = bytes[bytes.length - 100] === video[video.length - 100];
      (first ? firstWriting : secondWriting).open();
      await (first ? letFirstGo : firstWritten).opened;
      const token = await putPart(key, id, part, offset, bytes);
      if (first) firstWritten.open();
      return token;
    };
    const app = routes(media);
    const hash = await sha256HexBytes(video);
    await start(app, hash, video.length);

    const first = answer(put(app, hash, 1, video));
    await firstWriting.opened;
    const second = answer(put(app, hash, 1, other));
    await Promise.race([second, secondWriting.opened]);
    letFirstGo.open();
    const [, refused] = await Promise.all([first, second]);
    await app.request(`/api/media/${hash}/upload/finish`, { method: 'POST' });

    expect(refused).toEqual({ status: 409, body: { error: 'part-in-progress', received: 0 } });
    expect(await sha256HexBytes((await media.get(mediaKey(ORG, hash)))!)).toBe(hash);
  });
});

describe('the unfinished uploads an organisation holds', () => {
  it('refuses an eleventh upload while ten are unfinished', async () => {
    const app = routes(memoryStorage());
    for (let n = 1; n <= 10; n++) await start(app, hashOf(n), 1000);

    expect(await answer(start(app, hashOf(11), 1000))).toEqual({ status: 409, body: { error: 'too-many-uploads' } });
  });

  it('refuses an upload past 10 GiB declared in all', async () => {
    const app = routes(memoryStorage());
    for (let n = 1; n <= 5; n++) await start(app, hashOf(n), VIDEO_LIMITS.bytes);

    expect(await answer(start(app, hashOf(6), 1))).toEqual({ status: 409, body: { error: 'too-many-uploads' } });
  });

  it('goes on with an upload it holds already, at the cap', async () => {
    const app = routes(memoryStorage());
    for (let n = 1; n <= 10; n++) await start(app, hashOf(n), 1000);

    expect((await answer(start(app, hashOf(3), 1000))).status).toBe(200);
  });

  it('gives up the uploads left six days when a part of another arrives', async () => {
    const media = memoryStorage();
    const app = routes(media);
    const hash = await sha256HexBytes(video);
    await start(app, hashOf(1), 1000);
    await start(app, hash, video.length);
    org.store.query('UPDATE media_uploads SET updated_at = ? WHERE hash = ?', [Date.now() - 7 * DAY_MS, hashOf(1)]);

    await put(app, hash, 1, video);

    expect(org.store.query('SELECT hash FROM media_uploads')).toEqual([{ hash }]);
  });
});
