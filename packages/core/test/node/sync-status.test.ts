// What the sync says of itself (`syncStatusView`) as things happen to a device (spec 06 SYNC-R49, issue 69): the driver's
// events in, the texts' codes out, one test a case. The words are the web's (apps/web/test/syncState.test.ts).
import { describe, expect, it } from 'vitest';
import { syncStatus } from '../../src/core.ts';
import { answered, device, lastPage, offline, online, queued, type Step } from './sync-device.ts';

const sync = { type: 'sync' };
const rebased = { type: 'rebased' };
const retry = { type: 'timer', name: 'retry' };
/** The fault has lasted as long as it may before it is said. */
const lasted = { type: 'timer', name: 'fault' };
/** A failing server has answered well for long enough to be believed. */
const well = { type: 'timer', name: 'well' };
const refusedSocket = { type: 'socketClosed' };
/** A push the server took, and a page with more after it: the sync goes on. */
const taken = { type: 'answer', status: 200, body: { lastMutationId: 1, results: [] } };
const morePages = { type: 'answer', status: 200, body: { cookie: 'c2', lastMutationId: 0, more: true } };

/** The codes shown after `s`, with `pending` changes in the queue, once the short grace after a save or a load is over. */
function shown(s: Step, pending = 0) {
  const { stopped, connected, unreachable, busy, fault, failing } = s.state as Parameters<typeof syncStatus>[0];
  return syncStatus({ pending, stopped, connected, unreachable, busy, fault, failing, waitedLong: true }).texts.map((t) => t.code);
}

describe('the sync status', () => {
  it('is synced once a sync has gone all the way with nothing waiting', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, lastPage, rebased);

    expect(shown(s)).toEqual(['idle']);
  });

  it('counts the changes that wait while they are being sent', async () => {
    const d = await online();
    queued(d.db, 2);

    const s = await d.after(d.state, sync);

    expect(shown(s, 2)).toEqual(['pending']);
  });

  it('is offline when neither the connection nor a sync gets an answer', async () => {
    const d = await device();

    const s = await d.after(d.state, { type: 'start' }, refusedSocket, offline);

    expect(shown(s, 2)).toEqual(['offline', 'pending']);
  });

  it('is offline when syncs go on getting no answer though the connection seems open', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, offline, lasted);

    expect(shown(s)).toEqual(['offline']);
  });

  it.each([500, 503, 429])('is not synced from the moment the server answers %i, nor says more until it has lasted', async (status) => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(status));

    expect([shown(s), shown(s, 2)]).toEqual([['syncing'], ['pending']]);
  });

  it.each([500, 503, 429])('says that it cannot sync now, and that the changes are kept here, when the server has gone on answering %i', async (status) => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(status), lasted);

    expect([shown(s), shown(s, 2), shown(s, 1)]).toEqual([['failing'], ['failing', 'kept'], ['failing', 'keptOne']]);
  });

  it('waits fifteen seconds from the first failure, past the first new try, and no longer for a second one', async () => {
    const d = await online();

    const first = await d.after(d.state, sync, answered(500));
    const second = await d.after(first.state, retry, answered(500));

    const timer = expect.objectContaining({ type: 'timer', name: 'fault', ms: 15_000 }) as unknown;
    expect(first.effects).toContainEqual(timer);
    expect(second.effects).not.toContainEqual(timer);
  });

  it('never says more than that it syncs when a single try fails and the next one works', async () => {
    const d = await online();

    const failed = await d.after(d.state, sync, answered(500));
    const again = await d.after(failed.state, retry);
    const works = await d.after(again.state, lastPage, rebased);
    const later = await d.after(works.state, lasted);

    expect([failed, again, works, later].map((s) => shown(s))).toEqual([['syncing'], ['syncing'], ['idle'], ['idle']]);
  });

  it('goes on saying so while the next try is under way', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(500), lasted, retry);

    expect(shown(s)).toEqual(['failing']);
  });

  it('is not offline when the server refuses the connection but answers the sync with an error', async () => {
    const d = await device();

    const soon = await d.after(d.state, { type: 'start' }, refusedSocket, answered(503));
    const later = await d.after(soon.state, lasted);

    expect([shown(soon), shown(later)]).toEqual([['syncing'], ['failing']]);
  });

  it('is not offline when only the connection for signals is refused and the syncs work', async () => {
    const d = await device();

    const s = await d.after(d.state, { type: 'start' }, refusedSocket, lastPage, rebased);

    expect(shown(s)).toEqual(['syncing']);
  });

  it('says nothing new at once when the network is back and the server answers with an error', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, offline, lasted, retry, answered(503));

    expect(shown(s, 1)).toEqual(['pendingOne']);
  });

  it('is no longer offline once the connection is open again, while a file is uploaded', async () => {
    const d = await online();
    const withFiles = { ...(d.state as object), hooks: true };
    const away = await d.after(withFiles, refusedSocket, { type: 'timer', name: 'reconnect' }, refusedSocket, { type: 'pushLimit', limit: 1 }, offline, lasted);

    const back = await d.after(away.state, { type: 'timer', name: 'reconnect' }, { type: 'socketOpened' });

    expect([shown(away, 1), shown(back, 1)]).toEqual([['offline', 'pendingOne'], ['pendingOne']]);
  });

  it('is no longer offline once the server has answered, before the whole sync is done', async () => {
    const d = await online();
    queued(d.db, 1);
    const away = await d.after(d.state, sync, offline, lasted);

    const back = await d.after(away.state, retry, taken);

    expect([shown(away, 1), shown(back, 1)]).toEqual([['offline', 'pendingOne'], ['pendingOne']]);
  });

  it('syncs again, rather than cannot, when the server has answered well for five seconds and the sync goes on', async () => {
    const d = await online();

    const answer = await d.after(d.state, sync, answered(503), lasted, retry, morePages);
    const later = await d.after(answer.state, well);

    expect(answer.effects).toContainEqual(expect.objectContaining({ type: 'timer', name: 'well', ms: 5_000 }));
    expect([shown(later), shown(later, 2)]).toEqual([['syncing'], ['pending']]);
  });

  it('does not count the five seconds anew for each page of a long sync', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(503), lasted, retry, morePages, morePages);

    expect(s.effects).not.toContainEqual(expect.objectContaining({ name: 'well' }));
  });

  it('syncs again after five seconds of a file being uploaded, when the connection a failing server had closed is open', async () => {
    const d = await online();
    const withFiles = { ...(d.state as object), hooks: true };
    const failing = await d.after(withFiles, refusedSocket, { type: 'timer', name: 'reconnect' }, refusedSocket, { type: 'pushLimit', limit: 1 }, answered(503), lasted);

    const s = await d.after(failing.state, { type: 'timer', name: 'reconnect' }, { type: 'socketOpened' }, well);

    expect([shown(failing, 1), shown(s, 1)]).toEqual([['failing', 'keptOne'], ['pendingOne']]);
  });

  it('goes on saying that it cannot sync when the server takes the push and fails the pull, try after try', async () => {
    const d = await online();
    queued(d.db, 1);
    const failing = await d.after(d.state, sync, answered(503), lasted);

    const pushed = await d.after(failing.state, retry, taken);
    const failed = await d.after(pushed.state, answered(503));
    const nextTry = await d.after(failed.state, retry);
    const late = await d.after(nextTry.state, well); // the five seconds of the try before

    const same = ['failing', 'keptOne'];
    expect([pushed, failed, nextTry, late].map((s) => shown(s, 1))).toEqual([same, same, same, same]);
  });

  it('waits fifteen seconds again when the server fails after having answered well for a while', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(503), lasted, retry, morePages, well, answered(503));
    const later = await d.after(s.state, lasted);

    expect(s.effects).toContainEqual(expect.objectContaining({ type: 'timer', name: 'fault', ms: 15_000 }));
    expect([shown(s), shown(later)]).toEqual([['syncing'], ['failing']]);
  });

  it('is synced after a change the server refused, which is told of by itself', async () => {
    const d = await online();
    queued(d.db, 1);

    const s = await d.after(d.state, sync, { type: 'answer', status: 200, body: { lastMutationId: 1, results: [{ id: 1, error: 'not-found' }] } }, lastPage, rebased, lasted);

    expect(shown(s)).toEqual(['idle']);
  });

  it('says that it cannot sync now when the server refuses the whole sync', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(400, 'mutation-gap'), lasted);

    expect(shown(s, 2)).toEqual(['failing', 'kept']);
  });

  it('only says to sign in again once signed out, whatever failed before', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(500), lasted, retry, answered(401, 'unauthenticated'));

    expect([shown(s), shown(s, 2)]).toEqual([['authNeeded'], ['pending']]);
  });

  it('says that the changes are kept here when a file goes on failing to be uploaded, though the sync itself works', async () => {
    const d = await online();
    queued(d.db, 2);
    const held = [{ type: 'pushLimit', limit: 0, held: true }, lastPage, rebased];

    const soon = await d.after({ ...(d.state as object), hooks: true }, sync, ...held);
    const later = await d.after(soon.state, retry, ...held, lasted);

    expect([shown(soon, 2), shown(later, 2)]).toEqual([['pending'], ['failing', 'kept']]);
  });

  it('is synced again by itself as soon as a sync works', async () => {
    const d = await online();

    const s = await d.after(d.state, sync, answered(500), lasted, retry, lastPage, rebased);

    expect(shown(s)).toEqual(['idle']);
  });

  it('counts from the start of syncing a failure that came before it', async () => {
    const d = await device();
    const before = await d.after(d.state, sync, offline);

    const s = await d.after(before.state, { type: 'start' });

    expect(s.effects).toContainEqual(expect.objectContaining({ type: 'timer', name: 'fault' }));
  });
});
