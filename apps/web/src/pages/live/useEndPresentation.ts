import { t } from '../../i18n.ts';
import { outputWindow } from '../../live/outputWindow.ts';
import type { LiveControl } from '../../live/remote.ts';
import { useConfirm } from '../../ui/Dialog.tsx';
import { fun, funPick } from '../../ui/playful.ts';
import { playLiveLeaving } from './liveMotion.ts';

/**
 * Avsluta presentation in the window that presents `presentationId`, asked first. `ending` runs as it ends. Render
 * `dialog`; `ask` is the same dialog's, for a question of the caller's own.
 */
export function useEndPresentation(presentationId: string, live: LiveControl) {
  const { dialog, ask } = useConfirm();
  const end = async (ending?: () => void) => {
    const ok = await ask({ title: funPick(t('live.end'), [t('fun.endTitle1'), t('fun.endTitle2'), t('fun.endTitle3')]), text: t('live.endText'), confirm: fun(t('live.end'), t('fun.endConfirm')), compact: true });
    if (!ok) return;
    // The picture fades and its area closes first (liveMotion.ts), then the presentation ends; at once if the page is
    // left or out of sight meanwhile. Not what another tab has started since, while this one was suspended.
    await playLiveLeaving();
    const shown = live.pointer.presentationId;
    if (shown && shown !== presentationId) return;
    ending?.();
    live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
    // The output window closes with the presentation (Live.razor, Lars 2026-10-29); the page stays, editing.
    outputWindow().turn(false);
  };
  return { dialog, ask, end };
}
