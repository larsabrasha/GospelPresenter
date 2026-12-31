import { t } from '../i18n.ts';
import { TOAST_SHOW_MS, type ToastKind } from '../ui/Toast.tsx';

/** What a controller's press that may not have reached the screen says (issue 73). */
export interface PressWarnings {
  /** Sent, and not confirmed within 2 s. */
  unconfirmed: () => void;
  /** Not sent: there is no contact. */
  notSent: () => void;
}

export function pressWarnings(toast: (text: string, kind: ToastKind) => void): PressWarnings {
  let shownAt = -Infinity;
  const show = (text: string) => {
    shownAt = Date.now();
    toast(text, 'warning');
  };
  return {
    unconfirmed: () => show(t('remote.unconfirmed')),
    // One calm toast for quick presses: not started over while it shows, nor in place of the other, which is longer and
    // says to look at the screen.
    notSent: () => {
      if (Date.now() - shownAt >= TOAST_SHOW_MS) show(t('remote.notSent'));
    },
  };
}
