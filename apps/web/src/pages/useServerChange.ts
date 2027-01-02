import type { ReactNode } from 'react';
import { t } from '../i18n.ts';
import { forgetPresentation } from '../live/endPresentation.ts';
import { useConfirm } from '../ui/Dialog.tsx';

/**
 * The desktop app sent to another server or back to this computer, which closes the outputs: never unasked (Lars,
 * 2027-01-02; spec 06 DESK-R19). `go` asks the main process, which answers 'presenting' and does nothing while
 * something is presented here; the one who then chooses `confirm` ends it (`end`) and goes on. Null for one who stays.
 * Render `dialog` somewhere in the component.
 */
export function useServerChange(): {
  dialog: ReactNode;
  change: <T>(go: (end: boolean) => Promise<T | 'presenting'>, confirm: string, end?: () => void) => Promise<T | null>;
} {
  const { dialog, ask } = useConfirm();
  const change = async <T>(go: (end: boolean) => Promise<T | 'presenting'>, confirm: string, end = forgetPresentation): Promise<T | null> => {
    const answer = await go(false);
    if (answer !== 'presenting') return answer;
    if (!(await ask({ title: t('desktop.presentingTitle'), text: t('desktop.presentingText'), confirm }))) return null;
    end();
    const ended = await go(true);
    return ended === 'presenting' ? null : ended;
  };
  return { dialog, change };
}
