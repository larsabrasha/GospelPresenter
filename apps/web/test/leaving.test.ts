import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beforeLeaving, installLeaving, leaveWhenSaved, saveNow, type Flush } from '../src/leaving.ts';

/** A page with its database; `desktop` in the desktop app's window, whose question before it closes is `ask`. */
function page(o: { desktop?: boolean; saved?: () => Promise<boolean>; unsaved?: boolean; confirm?: boolean; field?: Flush } = {}) {
  const listeners = new Map<string, (e: Event) => void>();
  let ask: (() => Promise<boolean>) | undefined;
  const confirm = vi.fn(() => o.confirm ?? false);
  vi.stubGlobal('addEventListener', (name: string, fn: (e: Event) => void) => void listeners.set(name, fn));
  vi.stubGlobal('window', { confirm, ...(o.desktop ? { gpDesktop: { onSaveNow: (cb: () => Promise<boolean>) => (ask = cb) } } : {}) });
  if (o.field) beforeLeaving.add(o.field);
  installLeaving({ saved: o.saved ?? (async () => true), unsaved: o.unsaved ?? false });
  return {
    ask: () => ask!(),
    confirm,
    /** Whether the browser asks before the page goes. */
    asksOnLeaving() {
      const e = new Event('beforeunload', { cancelable: true });
      listeners.get('beforeunload')?.(e);
      return e.defaultPrevented;
    },
  };
}

describe('leaving the page', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    beforeLeaving.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('saves the fields before it asks whether the database is saved', async () => {
    const order: string[] = [];
    page({ field: async () => (order.push('field'), true), saved: async () => (order.push('database'), true) });

    const ok = await saveNow();

    expect([ok, ...order]).toEqual([true, 'field', 'database']);
  });

  it('tells of a field whose text was refused', async () => {
    page({ field: async () => false });

    expect(await saveNow()).toBe(false);
  });

  it('tells within 2 s when a save never ends', async () => {
    page({ saved: () => new Promise(() => {}) });

    const answer = saveNow();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(await answer).toBe(false);
  });

  it('tells when the database worker is gone', async () => {
    page({ saved: () => Promise.reject(new Error('database worker: gone')) });

    expect(await saveNow()).toBe(false);
  });

  it('answers the desktop window that asks before it closes, and asks nothing itself', async () => {
    const p = page({ desktop: true, unsaved: true });

    expect([await p.ask(), p.asksOnLeaving()]).toEqual([true, false]);
  });

  it.each([
    ['a field has text to save', { field: async () => true }, true],
    ['the database has a change to save', { unsaved: true }, true],
    ['everything is saved', { field: () => undefined }, false],
  ])('in a browser, when %s: asks %s', (_, state, asks) => {
    const p = page(state);

    expect(p.asksOnLeaving()).toBe(asks);
  });

  it('goes on in the desktop app once everything is saved, without a question', async () => {
    const p = page({ desktop: true });
    const go = vi.fn();

    await leaveWhenSaved(go);

    expect([go.mock.calls.length, p.confirm.mock.calls.length]).toEqual([1, 0]);
  });

  it.each([
    ['the desktop app', true, true],
    ['the desktop app', true, false],
    ['a browser', false, true],
    ['a browser', false, false],
  ])('in %s (desktop: %s), unsaved, goes only if told to: %s', async (_, desktop, confirm) => {
    page({ desktop, saved: async () => false, unsaved: true, confirm });
    const go = vi.fn();

    await leaveWhenSaved(go);

    expect(go).toHaveBeenCalledTimes(confirm ? 1 : 0);
  });

  it('asks nothing when the database does not answer but has nothing to save, as on a page that did not start', async () => {
    const p = page({ saved: async () => false, unsaved: false });
    const go = vi.fn();

    await leaveWhenSaved(go);

    expect([go.mock.calls.length, p.confirm.mock.calls.length]).toEqual([1, 0]);
  });

  it('has the browser ask no second time once told to go', async () => {
    const p = page({ saved: async () => false, unsaved: true, confirm: true });
    let asked: boolean | undefined;

    await leaveWhenSaved(() => void (asked = p.asksOnLeaving()));

    expect(asked).toBe(false);
  });

  it('has the browser ask as before once told to stay', async () => {
    const p = page({ saved: async () => false, unsaved: true, confirm: false });

    await leaveWhenSaved(() => undefined);

    expect(p.asksOnLeaving()).toBe(true);
  });
});
