// Which new features the web app shows (docs/new-features.md): what the server says, and nothing else. The names are
// made up, so the app's own list may be empty.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewFeatureList } from '@gp/core';

const MADE_UP: NewFeatureList = { singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' } };
const FISH = 'singingFish' as never;

/** What the server answers `/api/auth/state` with: a body, a status that refuses, or null for no network. */
let server: { status?: number; body?: object } | null;
let asked: string[];
let onWindow: Map<string, () => void>;
let onDocument: Map<string, () => void>;

/** A page opened fresh: the module with nothing in its memory. `list` is the features not approved yet. */
async function openPage(list = MADE_UP) {
  vi.resetModules();
  const { installNewFeatures, useNewFeature } = await import('../src/newFeatures.ts');
  const Page = () => createElement('div', null, useNewFeature(FISH) && 'Sjungande fisk');
  installNewFeatures(list);
  const shows = () => renderToString(createElement(Page)).includes('Sjungande fisk');
  const beforeTheAnswer = shows();
  await answered();
  return { shows, beforeTheAnswer };
}
/** The made-up server answers at once: its answer has been read when the next timer runs. */
const answered = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  server = { body: { newFeatures: [] } };
  asked = [];
  onWindow = new Map();
  onDocument = new Map();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('addEventListener', (name: string, fn: () => void) => onWindow.set(name, fn));
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: (name: string, fn: () => void) => onDocument.set(name, fn) });
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    if (!server) throw new TypeError('no network');
    const { status = 200, body } = server;
    return { ok: status < 300, status, text: async () => JSON.stringify(body) };
  });
});

describe('a new feature in the web app', () => {
  it('is shown where the server has it on', async () => {
    server = { body: { newFeatures: ['singingFish'] } };

    expect((await openPage()).shows()).toBe(true);
  });

  it('is not shown where the server has it off', async () => {
    expect((await openPage()).shows()).toBe(false);
  });

  it('is not shown until the server has answered', async () => {
    server = { body: { newFeatures: ['singingFish'] } };

    expect((await openPage()).beforeTheAnswer).toBe(false);
  });

  it.each([
    ['an older server, which says nothing of new features', { body: { setupRequired: false } }],
    ['a server that answers something else there', { body: { newFeatures: 'singingFish' } }],
    ['a server that refuses', { status: 403, body: { error: 'device-not-paired', newFeatures: ['singingFish'] } }],
    ['no network', null],
  ])('is not shown with %s', async (_what, answer) => {
    server = answer;

    expect((await openPage()).shows()).toBe(false);
  });

  it("is not turned on by the page's address or the browser's storage", async () => {
    vi.stubGlobal('location', new URL('https://app.example.org/?newFeatures=on&singingFish=1#singingFish'));
    const kept = JSON.stringify({ newFeatures: ['singingFish'], singingFish: true, token: 't', me: { newFeatures: ['singingFish'] } });
    for (const name of ['localStorage', 'sessionStorage']) vi.stubGlobal(name, { getItem: (key: string) => (key === 'gp.server' ? null : kept), setItem: () => undefined, removeItem: () => undefined });

    expect((await openPage()).shows()).toBe(false);
  });

  it('is asked for again when the network comes back', async () => {
    server = null;
    const page = await openPage();
    server = { body: { newFeatures: ['singingFish'] } };

    onWindow.get('online')!();
    await answered();

    expect(page.shows()).toBe(true);
  });

  it('goes from an open page once the server has it off and the page is shown again', async () => {
    server = { body: { newFeatures: ['singingFish'] } };
    const page = await openPage();
    server = { body: { newFeatures: [] } };

    onDocument.get('visibilitychange')!();
    await answered();

    expect(page.shows()).toBe(false);
  });

  it("does not come back with an older question's answer that arrives after a newer one's", async () => {
    const answers: ((names: string[]) => void)[] = [];
    vi.stubGlobal('fetch', () => new Promise((resolve) => answers.push((newFeatures) => resolve({ ok: true, status: 200, text: async () => JSON.stringify({ newFeatures }) }))));
    const page = await openPage();
    onDocument.get('visibilitychange')!();

    answers[1]!([]);
    await answered();
    answers[0]!(['singingFish']);
    await answered();

    expect(page.shows()).toBe(false);
  });

  it('stays on an open page that loses its network, and is gone from one opened without it', async () => {
    server = { body: { newFeatures: ['singingFish'] } };
    const page = await openPage();
    server = null;
    onDocument.get('visibilitychange')!();
    await answered();

    expect(page.shows()).toBe(true);
    expect((await openPage()).shows()).toBe(false);
  });

  it('asks the server nothing while the list is empty', async () => {
    await openPage({});

    expect(asked).toEqual([]);
  });
});
