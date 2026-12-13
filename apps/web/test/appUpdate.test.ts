import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAppUpdate, restartToUpdate } from '../src/appUpdate.ts';
import { holdNewBuild, installNewBuild } from '../src/newBuild.ts';

// Node has no window or document; the desktop app's preload is stood in for, and a page without a build mark (the
// dev server's), whose newer-build checks never start.
function desktop(page: { presenting?: boolean; saved?: boolean | (() => boolean) } = {}) {
  const installUpdate = vi.fn(async () => true);
  vi.stubGlobal('window', { gpDesktop: { installUpdate } });
  vi.stubGlobal('document', { querySelector: () => null });
  const saved = page.saved ?? true;
  installNewBuild(() => false, async () => (typeof saved === 'function' ? saved() : saved));
  installAppUpdate(() => page.presenting ?? false, () => () => undefined);
  return installUpdate;
}

describe('restarting into a downloaded desktop version', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('restarts once nothing is presented and the writes are saved', async () => {
    const installUpdate = desktop();

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([true, 1]);
  });

  it('does not restart while anything is presented, though the button was clicked', async () => {
    const installUpdate = desktop({ presenting: true });

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });

  it('does not restart when presenting began while the writes were saved', async () => {
    const page = { presenting: false, saved: () => ((page.presenting = true), true) };
    const installUpdate = desktop(page);

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });

  it('does not restart when the writes are not saved', async () => {
    const installUpdate = desktop({ saved: false });

    const ok = await restartToUpdate();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });

  it('does not restart while a long job holds the page, as an upload or an import does', async () => {
    const installUpdate = desktop();
    const release = holdNewBuild();

    const ok = await restartToUpdate();
    release();

    expect([ok, installUpdate.mock.calls.length]).toEqual([false, 0]);
  });
});
