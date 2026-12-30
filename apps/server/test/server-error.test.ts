// The path an error is logged with (server-error.ts): a secret in it is masked, as it is kept elsewhere only as a hash.
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { inOrg, logServerErrors, maskedPath } from '../src/server-error.ts';

describe('the path an error is logged with', () => {
  it.each([
    ['/cal/kyrkan-AbCdEfGh12345678.ics', '/cal/*'],
    ['/api/calendar/gpcal_0123456789012345678901234567890123456789abc.ics', '/api/calendar/*'],
    ['/api/play/gppt_secret/3f2a9c', '/api/play/*/*'],
    ['/api/screen/scr_secret/state', '/api/screen/*/state'],
    ['/api/live/screens/token/tok_secret', '/api/live/screens/token/*'],
    ['/api/watch/ABC123/events', '/api/watch/*/events'],
    ['/api/display/XYZ789/exists', '/api/display/*/exists'],
    ['/api/watch/sync/socket', '/api/watch/*/socket'],
  ])('masks the secret of %s', (path, masked) => {
    expect(maskedPath(path)).toBe(masked);
  });

  it.each([
    ['/api/users/user-1/logins/google/123', '/api/users/*/logins/google/*'],
    ['/api/nowhere/markor@example.org', '/api/*/*'],
  ])('masks every id and what is no address of the server in %s', (path, masked) => {
    expect(maskedPath(path)).toBe(masked);
  });

  it('keeps a path that holds no secret as it is', () => {
    expect(maskedPath('/api/sync/push')).toBe('/api/sync/push');
  });

  it('goes with the organisation the request was for, where the route found it before it threw', async () => {
    const logged: Record<string, unknown>[] = [];
    const app = new Hono();
    const routes = new Hono();
    logServerErrors(app, (e) => logged.push(e));
    routes.get('/api/sync/pull', (c) => {
      inOrg(c, 'org-1');
      throw new Error('boom');
    });
    routes.get('/api/sync/push', () => {
      throw new Error('boom');
    });
    app.route('/', routes);

    await app.request('/api/sync/pull');
    await app.request('/api/sync/push');

    expect(logged.map((l) => l.orgId)).toEqual(['org-1', undefined]);
  });

  it('is what the log gets when a route throws', async () => {
    const logged: Record<string, unknown>[] = [];
    const app = new Hono();
    logServerErrors(app, (e) => logged.push(e));
    app.get('/api/watch/:code/state', () => {
      throw new Error('boom');
    });

    await app.request('/api/watch/SECRET/state');

    expect(logged[0]?.path).toBe('/api/watch/*/state');
  });

  // Hono 4 let one through to the platform, which logs it with its text; Hono 5 hands it to onError, in an Error.
  it.each([['a text', 'sagt av Markör'], ['an object', { said: 'sagt av Markör' }]])('is logged without what it says when %s is thrown, no Error', async (_, thrown) => {
    const logged: Record<string, unknown>[] = [];
    const app = new Hono();
    logServerErrors(app, (e) => logged.push(e));
    app.get('/api/sync/pull', () => {
      throw thrown;
    });

    const res = await app.request('/api/sync/pull');

    expect([res.status, await res.json()]).toEqual([500, { error: 'internal' }]);
    expect(logged).toEqual([{ event: 'server-error', method: 'GET', path: '/api/sync/pull', error: 'Error', code: 'other', at: expect.any(Array) }]);
  });
});
