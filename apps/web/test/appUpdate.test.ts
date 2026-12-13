import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAppUpdate, restartToUpdate } from '../src/appUpdate.ts';

// Node has no window; the desktop app's preload is stood in for.
function desktop(installed: boolean) {
  const installUpdate = vi.fn(async () => installed);
  vi.stubGlobal('window', { gpDesktop: { installUpdate } });
  return installUpdate;
}

describe('restarting into a downloaded desktop version', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('restarts once nothing is presented and the writes are saved', async () => {
    const installUpdate = desktop(true);
    installAppUpdate(() => false, () => () => undefined, async () => true);

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([true, 1]);
  });

  it('does not restart while this window presents, though the button was clicked', async () => {
    const installUpdate = desktop(true);
    installAppUpdate(() => true, () => () => undefined, async () => true);

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });

  it('does not restart when presenting began while the writes were saved', async () => {
    const installUpdate = desktop(true);
    let presenting = false;
    installAppUpdate(() => presenting, () => () => undefined, async () => ((presenting = true), true));

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });

  it('does not restart when the writes are not saved', async () => {
    const installUpdate = desktop(true);
    installAppUpdate(() => false, () => () => undefined, async () => false);

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });
});
