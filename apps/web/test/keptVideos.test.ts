import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordMediaBlobSql, Sha256 } from '@gp/core';
import { Core } from '@gp/core/core';
import { DEFAULT_MEDIA_POLICY, presentationOfflineState, setPinned, SyncClient } from '@gp/sync/client';
import { openWaSqlite } from '@gp/sync/wa-sqlite-node';
import { dbFileName } from '../src/db/share.ts';
import { checkVideos, keepVideos } from '../src/db/videoFiles.ts';
import { holdVideo, keptVideoUrl, playVideosOf, videoFolder } from '../src/db/videoFolders.ts';
import { Disk, FakeLocks } from './fakeOpfs.ts';

// The videos a device keeps whole (docs/media-and-files.md, "Videos kept whole"), for several accounts and
// organisations on one private storage.

let disk: Disk;
let locks: FakeLocks;
beforeEach(() => {
  disk = new Disk();
  locks = new FakeLocks();
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => disk.root, estimate: async () => ({ quota: disk.room, usage: disk.used() }) }, locks });
});
afterEach(() => vi.unstubAllGlobals());

const SIZE = 100;
/** A video of SIZE bytes, each of them `n`. */
function video(n: number) {
  const bytes = new Uint8Array(SIZE).fill(n);
  const sha = new Sha256();
  sha.update(bytes);
  return { bytes, hash: sha.hex() };
}
const one = video(1);
const two = video(2);

/** The server's videos, and which were asked for, from which byte. */
function server(...has: ReturnType<typeof video>[]) {
  const asked: [string, number][] = [];
  const get = async (hash: string, offset: number) => {
    asked.push([hash, offset]);
    const found = has.find((v) => v.hash === hash);
    return found ? new Response(found.bytes.slice(offset), { status: offset ? 206 : 200 }) : new Response(null, { status: 404 });
  };
  return { get, asked };
}

const policy = { ...DEFAULT_MEDIA_POLICY, persistent: true, today: '2026-11-01' };

/** An account in an organisation on this device, with a presentation kept offline for each of its videos. */
async function account(userId: string, orgId: string, ...videos: ReturnType<typeof video>[]) {
  const client = await SyncClient.open(await openWaSqlite(), {
    transport: { post: () => Promise.reject(new TypeError('offline')) },
    ctx: { userId, role: 'admin' },
    core: new Core(),
  });
  for (const [i, { hash }] of videos.entries()) {
    const still = 'f'.repeat(64);
    await client.localWrite([recordMediaBlobSql(still, 'image/webp', 1, new Uint8Array(1), 1), recordMediaBlobSql(hash, 'video/mp4', SIZE, null, 1)]);
    await client.mutate('addVideo', {
      id: `V${i}`, fileName: 'Dop.mp4', contentType: 'video/mp4', codec: 'h264', hash, size: SIZE, duration: 3000, width: 160, height: 90, stillHash: still, thumbHash: still, createdAt: 1,
    } as never);
    await client.mutate('createPresentation', { id: `P${i}`, name: 'Söndag', eventDate: null } as never);
    await client.mutate('addVideoToPresentation', { itemId: `I${i}`, presentationId: `P${i}`, videoId: `V${i}` } as never);
    await setPinned(client, `P${i}`, true);
  }
  const dbFile = dbFileName({ userId, orgId });
  await disk.root.put(dbFile, new Uint8Array(1));
  const folder = videoFolder(dbFile);
  /** Notes a video as here, as an earlier run of the app left it. */
  const note = (hash: string, received = SIZE) =>
    client.localWrite([{ sql: 'INSERT INTO video_files (hash, size, received, used_at) VALUES (?, ?, ?, 1)', params: [hash, SIZE, received] }]);
  const noted = async () => Object.fromEntries((await client.query('SELECT hash, received FROM video_files')).map((r) => [String(r.hash), Number(r.received)]));
  const keep = (get = server(one, two).get, room = 0) => keepVideos(client, folder, policy, room, get, () => {});
  return { client, dbFile, folder, note, noted, keep };
}

/** Moves the videos shared before, as the worker does at its next start: it has forgotten what failed. */
async function moveShared(accounts: Awaited<ReturnType<typeof account>>[], { readable = true, mayMove = async () => true } = {}) {
  vi.resetModules();
  const { moveSharedVideos } = await import('../src/db/sharedVideos.ts');
  const named = async () => (readable ? new Map(await Promise.all(accounts.map(async (a) => [a.dbFile, new Set(Object.keys(await a.noted()))] as const))) : null);
  await moveSharedVideos(named, mayMove);
}

/** The folder every account shared before, with what was in it. */
async function sharedWith(files: Record<string, Uint8Array<ArrayBuffer>>) {
  const shared = await disk.root.getDirectoryHandle('videos', { create: true });
  for (const [name, bytes] of Object.entries(files)) await shared.put(name, bytes);
  return shared;
}

/** The video files on the disk, without the databases. */
const videosOnDisk = () => Object.fromEntries(Object.entries(disk.root.list()).filter(([name]) => name.includes('/')));

describe('the videos of several accounts and organisations on one device', () => {
  it.each([
    ['the same account in another organisation', 'anna', 'annexet'],
    ['another account in the same organisation', 'bo', 'kyrkan'],
  ])('are left alone when %s cleans up', async (_who, userId, orgId) => {
    const anna = await account('anna', 'kyrkan', one);
    const other = await account(userId, orgId, two);
    await anna.keep();

    await other.keep();

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${other.folder}/${two.hash}`]: SIZE });
  });

  it('are dropped only from the one that no longer keeps them', async () => {
    const anna = await account('anna', 'kyrkan', one);
    const bo = await account('bo', 'kyrkan', one);
    await anna.keep();
    await bo.keep();
    await setPinned(anna.client, 'P0', false);

    await anna.keep();

    expect(videosOnDisk()).toEqual({ [`${bo.folder}/${one.hash}`]: SIZE });
  });
});

describe('what the device says is here', () => {
  it('is not all of a presentation when the video’s file is gone', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);

    await checkVideos(anna.client, anna.folder);

    expect((await presentationOfflineState(anna.client, 'P0')).complete).toBe(false);
    expect(await anna.noted()).toEqual({});
  });

  it('is the part that is left, which the next fetch goes on from', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await (await disk.root.getDirectoryHandle(anna.folder, { create: true })).put(`${one.hash}.part`, one.bytes.slice(0, 40));
    const { get, asked } = server(one);

    await checkVideos(anna.client, anna.folder);
    const noted = await anna.noted();
    await anna.keep(get);

    expect([noted, asked]).toEqual([{ [one.hash]: 40 }, [[one.hash, 40]]]);
    expect(await anna.noted()).toEqual({ [one.hash]: SIZE });
  });

  it('is the whole video when the app closed after the file was whole, before it was noted', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash, 60);
    await (await disk.root.getDirectoryHandle(anna.folder, { create: true })).put(one.hash, one.bytes);

    await checkVideos(anna.client, anna.folder);

    expect(await anna.noted()).toEqual({ [one.hash]: SIZE });
  });

  it('is checked at each run too: a video whose file is gone is fetched again', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);

    await anna.keep();

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE });
  });

  it.each(['the folder shared before', 'its own folder'])('is unchanged when %s cannot be read this once', async (which) => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    const folder = which === 'its own folder' ? anna.folder : 'videos';
    await (await disk.root.getDirectoryHandle(folder, { create: true })).put(one.hash, one.bytes);
    disk.failing = folder;

    await expect(checkVideos(anna.client, anna.folder)).rejects.toThrow(folder);

    expect(await anna.noted()).toEqual({ [one.hash]: SIZE });
  });
});

describe('a video in a player', () => {
  it('is not dropped while it is held, and goes once it is let go', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.keep();
    await setPinned(anna.client, 'P0', false);
    const release = holdVideo(one.hash);

    await anna.keep();
    const meanwhile = [Object.keys(videosOnDisk()).length, await anna.noted()];
    release();
    await Promise.resolve();
    await anna.keep();

    expect(meanwhile).toEqual([1, { [one.hash]: SIZE }]);
    expect([videosOnDisk(), await anna.noted()]).toEqual([{}, {}]);
  });

  it('plays from the folder shared before until it is moved, then from the account’s own, and not at all once dropped', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    playVideosOf({ userId: 'anna', orgId: 'kyrkan' });

    const before = await keptVideoUrl(one.hash);
    await moveShared([anna]);
    const after = await keptVideoUrl(one.hash);
    const again = await keptVideoUrl(one.hash);
    await setPinned(anna.client, 'P0', false);
    await anna.keep();

    expect([before, after]).toEqual([expect.stringMatching(/^blob:/), expect.stringMatching(/^blob:/)]);
    expect([after === before, again === after]).toEqual([false, true]);
    expect(await keptVideoUrl(one.hash)).toBeNull();
  });
});

describe('moving the videos every account shared before', () => {
  it('gives each account its own, fetches nothing again and leaves no folder behind', async () => {
    const anna = await account('anna', 'kyrkan', one);
    const annex = await account('anna', 'annexet', two);
    await anna.note(one.hash);
    await annex.note(two.hash);
    await sharedWith({ [one.hash]: one.bytes, [two.hash]: two.bytes });
    const { get, asked } = server();

    await moveShared([anna, annex]);
    await anna.keep(get);
    await annex.keep(get);

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${annex.folder}/${two.hash}`]: SIZE });
    expect([asked, disk.root.entriesByName.has('videos')]).toEqual([[], false]);
  });

  it('gives a video two of them keep to both', async () => {
    const anna = await account('anna', 'kyrkan', one);
    const bo = await account('bo', 'kyrkan', one);
    await anna.note(one.hash);
    await bo.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });

    await moveShared([anna, bo]);

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${bo.folder}/${one.hash}`]: SIZE });
  });

  it('moves a part too, so the fetch goes on from it', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash, 40);
    await sharedWith({ [`${one.hash}.part`]: one.bytes.slice(0, 40) });
    const { get, asked } = server(one);

    await moveShared([anna]);
    await anna.keep(get);

    expect([asked, await anna.noted()]).toEqual([[[one.hash, 40]], { [one.hash]: SIZE }]);
  });

  it('deletes a video no database of the device names', async () => {
    const anna = await account('anna', 'kyrkan');
    await sharedWith({ [one.hash]: one.bytes, [`${two.hash}.part`]: two.bytes });

    await moveShared([anna]);

    expect(Object.keys(disk.root.list())).toEqual([anna.dbFile]);
  });

  it('touches nothing while one of the databases cannot be read, and the video still counts as here', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes, [two.hash]: two.bytes });
    const { get, asked } = server();

    await moveShared([anna], { readable: false });
    await anna.keep(get);

    expect(videosOnDisk()).toEqual({ [`videos/${one.hash}`]: SIZE, [`videos/${two.hash}`]: SIZE });
    expect([asked, await anna.noted()]).toEqual([[], { [one.hash]: SIZE }]);
  });

  it.each([
    ['after one copy was made', async (bo: string) => (await disk.root.getDirectoryHandle(bo, { create: true })).put(one.hash, one.bytes)],
    ['in the middle of a copy', async (bo: string) => (await disk.root.getDirectoryHandle(bo, { create: true })).put(`${one.hash}.copy`, one.bytes.slice(0, 30))],
  ])('goes on where it was when the app closed %s', async (_when, left) => {
    const anna = await account('anna', 'kyrkan', one);
    const bo = await account('bo', 'kyrkan', one);
    await anna.note(one.hash);
    await bo.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    await left(bo.folder);

    await bo.keep(server().get); // before the move has been tried again
    await moveShared([bo, anna]);
    await bo.keep(server().get);

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${bo.folder}/${one.hash}`]: SIZE });
  });

  it('leaves a video two of them keep where it is when the disk is full, counted as here by both, until there is room', async () => {
    const anna = await account('anna', 'kyrkan', one);
    const bo = await account('bo', 'kyrkan', one);
    await anna.note(one.hash);
    await bo.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    disk.room = disk.used() + SIZE / 2;
    const { get, asked } = server();

    await moveShared([anna, bo]);
    await anna.keep(get);
    await bo.keep(get);
    const full = [videosOnDisk(), asked, await anna.noted(), await bo.noted()];
    disk.room = Infinity;
    await moveShared([anna, bo]);

    expect(full).toEqual([{ [`videos/${one.hash}`]: SIZE }, [], { [one.hash]: SIZE }, { [one.hash]: SIZE }]);
    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${bo.folder}/${one.hash}`]: SIZE });
  });

  it('leaves a video that plays where it is, and moves it once it is let go', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    const release = holdVideo(one.hash);

    await moveShared([anna]);
    const playing = videosOnDisk();
    release();
    await Promise.resolve();
    await moveShared([anna]);

    expect(playing).toEqual({ [`videos/${one.hash}`]: SIZE });
    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE });
  });

  it('neither moves nor deletes when the window begins to present while the files are looked at', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes, [two.hash]: two.bytes });
    const mayMove = vi.fn(async () => false).mockResolvedValueOnce(true);

    await moveShared([anna], { mayMove });

    expect(videosOnDisk()).toEqual({ [`videos/${one.hash}`]: SIZE, [`videos/${two.hash}`]: SIZE });
  });

  it('loses nothing when two tabs start at once', async () => {
    const anna = await account('anna', 'kyrkan', one, two);
    const bo = await account('bo', 'kyrkan', one);
    for (const a of [anna, bo]) await a.note(one.hash);
    await anna.note(two.hash);
    await sharedWith({ [one.hash]: one.bytes, [two.hash]: two.bytes });
    const { get, asked } = server();

    await Promise.all([moveShared([anna, bo]), moveShared([anna, bo]), anna.keep(get), bo.keep(get)]);
    await Promise.all([anna.keep(get), bo.keep(get)]);

    expect(videosOnDisk()).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE, [`${anna.folder}/${two.hash}`]: SIZE, [`${bo.folder}/${one.hash}`]: SIZE });
    expect(asked).toEqual([]);
  });
});

describe('when the videos shared before may be moved', () => {
  afterEach(() => vi.doUnmock('../src/db/otherDatabases.ts'));

  /** The worker's start for an account: what is here is checked, then a run, until it is over. `others` is what the other databases name. */
  async function run(a: Awaited<ReturnType<typeof account>>, { idle = true, others = null as Map<string, ReadonlySet<string>> | null } = {}) {
    vi.resetModules();
    vi.doMock('../src/db/otherDatabases.ts', () => ({ videosOfOthers: async () => others }));
    const { videoRuns } = await import('../src/db/videoRuns.ts');
    const failed = vi.fn();
    const runs = videoRuns({ client: () => a.client, dbFile: () => a.dbFile, policy: () => policy, room: () => 0, get: server().get, changed: () => {}, idle: () => idle, failed });
    await runs.check();
    runs.sync();
    await runs.clear();
    return { files: videosOnDisk(), failed };
  }

  it('is not at a start that could not read them: the video and what is noted of it are left, and moved by the run after', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    disk.failing = 'videos';

    const { files, failed } = await run(anna);

    expect(files).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE });
    expect(await anna.noted()).toEqual({ [one.hash]: SIZE });
    expect(failed).toHaveBeenCalledOnce();
  });

  it('is not while another database cannot be read: a video only that one names is left', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await account('bo', 'kyrkan', two);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes, [two.hash]: two.bytes });

    const { files, failed } = await run(anna, { others: null });

    expect(files).toEqual({ [`videos/${one.hash}`]: SIZE, [`videos/${two.hash}`]: SIZE });
    expect(failed).not.toHaveBeenCalled();
  });

  it('is when nothing is presented from this window and every tab holds what it plays', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    locks.held.push({ name: '.ahp-mine', mode: 'exclusive', clientId: 'here' });

    expect((await run(anna)).files).toEqual({ [`${anna.folder}/${one.hash}`]: SIZE });
  });

  it('is not while this window presents', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });

    expect((await run(anna, { idle: false })).files).toEqual({ [`videos/${one.hash}`]: SIZE });
  });

  it('is not while a tab runs a build from before, which holds nothing', async () => {
    const anna = await account('anna', 'kyrkan', one);
    await anna.note(one.hash);
    await sharedWith({ [one.hash]: one.bytes });
    locks.held.push({ name: '.ahp-older', mode: 'exclusive', clientId: 'older' });

    expect((await run(anna)).files).toEqual({ [`videos/${one.hash}`]: SIZE });
  });
});
