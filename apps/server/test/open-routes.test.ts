// The routes that need no sign-in take a body from anyone: whatever JSON it is, the answer is the route's own, never a
// fault of the server's (`server-error` in its log).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFakeGoogle, type FakeGoogle } from './fake-google.ts';
import { api, startAdapter, type AdapterName, type Harness } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const ROUTES = [
  '/api/oauth/register',
  '/api/oauth/token',
  '/api/screen',
  '/api/kiosk/start',
  '/api/guest/none/open',
  '/api/guest/none/claim',
  '/api/auth/setup',
  '/api/auth/host-window',
  '/api/auth/google/begin',
  '/api/auth/google/finish',
  '/api/auth/passkey/begin',
  '/api/auth/passkey/finish',
  '/api/auth/invites/lookup',
  '/api/auth/recover',
  '/api/auth/signout',
  '/api/auth/email/confirm',
  '/api/auth/superadmin',
  '/api/pair/claim',
];
const BODIES = [null, [], [null], 7, 'text', true, {}, { id: null, token: [], code: {}, redirect_uris: [null], grant_type: null }];

let fake: FakeGoogle;
beforeAll(async () => {
  fake = await startFakeGoogle();
});
afterAll(() => fake?.close());

describe.each(adapters)('%s adapter: a route that needs no sign-in', (adapterName) => {
  let h: Harness;
  beforeAll(async () => {
    h = await startAdapter(adapterName, {
      google: { url: fake.url, clientId: fake.clientId, clientSecret: fake.clientSecret },
      passkeys: { rpId: 'localhost', origins: ['http://localhost'] },
    });
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it.each(ROUTES)('%s answers any JSON without a fault', async (path) => {
    const answers = await Promise.all(BODIES.map(async (body) => (await fetch(h.url + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status));

    expect(answers.filter((status) => status === 500)).toEqual([]);
  });

  it.each([
    ['/api/oauth/register', 'invalid_redirect_uri'],
    ['/api/oauth/token', 'unsupported_grant_type'],
  ])('%s refuses a body that is no object as one that says nothing', async (path, error) => {
    const r = await api<{ error: string }>(h, 'POST', path, { body: null });

    expect([r.status, r.body.error]).toEqual([400, error]);
  });
});
