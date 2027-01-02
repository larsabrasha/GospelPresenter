import { afterEach, describe, expect, it, vi } from 'vitest';
import { appSignIn } from '../src/auth/appSignIn.ts';

const start = vi.hoisted(() => vi.fn<() => Promise<{ url: string }>>());
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ start }) }));
vi.mock('../src/server.ts', () => ({ serverChangeable: true, serverUrl: (path: string) => path }));

/** The phone app's sign-in, whose sheet closes with what `start` answers: why it ended without a token. */
async function endedWith(): Promise<string> {
  vi.stubGlobal('window', {});
  const phone = appSignIn()!;
  return new Promise((resolve) => {
    phone.onSignInEnded!(resolve);
    void phone.openSignIn('/api/app-login?device=iPhone');
  });
}

describe("the phone app's sign-in that ends without a token", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says that the Google account is not linked when the server hands that back', async () => {
    start.mockResolvedValue({ url: 'gospelpresenter://auth#error=not-linked' });
    expect(await endedWith()).toBe('not-linked');
  });

  it('has failed when the link holds neither a token nor a reason it knows', async () => {
    start.mockResolvedValue({ url: 'gospelpresenter://auth#error=else' });
    expect(await endedWith()).toBe('failed');
  });

  it('is cancelled when the sheet is closed', async () => {
    start.mockRejectedValue({ code: 'cancelled' });
    expect(await endedWith()).toBe('cancelled');
  });
});
