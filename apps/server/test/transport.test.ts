// What the sync client hears of an answer (`httpTransport`): an error's status whatever its body, so that a server behind
// a proxy that is down is told from no connection (spec 06 SYNC-R49, issue 69).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpTransport } from '@gp/sync/client';

describe('httpTransport', () => {
  afterEach(() => void vi.unstubAllGlobals());

  const answers = (status: number, body: string) => vi.stubGlobal('fetch', async () => new Response(body, { status }));
  const post = () => httpTransport({ baseUrl: 'http://localhost', token: 't' }).post('/api/sync/pull', {});

  it.each([502, 503, 429])('gives the status of an error whose body is a page, not JSON (%i)', async (status) => {
    answers(status, '<html>Bad gateway</html>');

    const answer = await post();

    expect(answer).toEqual({ status, body: null });
  });

  it("gives an error's own JSON", async () => {
    answers(401, '{"error":"unauthenticated"}');

    const answer = await post();

    expect(answer).toEqual({ status: 401, body: { error: 'unauthenticated' } });
  });

  it('takes a page where a sync answer should be for no answer, as of a network that asks to be signed in to', async () => {
    answers(200, '<html>Welcome to the Wi-Fi</html>');

    await expect(post()).rejects.toThrow();
  });
});
