// How the element with the focus got it (PLAT-R26), written on it as `data-focus-from`: `tab` by the Tab key, `pointer`
// by a press. `:focus-visible` alone does not tell: Chromium turns it on for a slide clicked long ago as soon as any key
// is pressed, and who presents clicks a slide and goes on with the arrows. Focus set by the app itself while the keys are
// used (a dialog closed gives it back) leaves what was written before.

/** The last thing used: Tab, another key, or a press of the mouse or a finger. */
let last: 'tab' | 'key' | 'pointer' = 'key';

const write = (el: EventTarget | null, from: string) => {
  if (el instanceof HTMLElement) el.dataset.focusFrom = from;
};

/** Follows the focus; called once, as the app starts. */
export function installFocusFrom(): void {
  addEventListener(
    'keydown',
    (e) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      last = e.key === 'Tab' && !e.ctrlKey && !e.metaKey ? 'tab' : 'key'; // ⌥Tab is Safari's Tab to every button
    },
    true,
  );
  addEventListener(
    'pointerdown',
    (e) => {
      last = 'pointer';
      // A press on what has the focus already moves none.
      const had = document.activeElement;
      if (had !== document.body && e.target instanceof Node && had?.contains(e.target)) write(had, 'pointer');
    },
    true,
  );
  // Back from another window the focus comes anew: neither Tab nor a press moved it.
  addEventListener('blur', (e) => e.target === window && (last = 'key'));
  document.addEventListener('focusin', (e) => last !== 'key' && write(e.target, last), true);
}

/** Whether Tab moved the focus to `el`. */
export const reachedByTab = (el: Element): boolean => el instanceof HTMLElement && el.dataset.focusFrom === 'tab';

/** The keys have moved on from the slide Tab reached (an arrow, a number): it is not what ↵ shows any more. */
export const leaveTab = (el: Element): void => {
  if (reachedByTab(el)) write(el, 'left');
};

/**
 * Hands the focus to `el`, in the place of a button that went as it was pressed; nothing scrolls. After a press of the
 * mouse it is `app-quiet`, never drawn (`QUIET_FOCUS`): who presents by the mouse sees the page as it was.
 */
export function handFocus(el: HTMLElement | null): void {
  if (!el || document.activeElement !== document.body) return;
  const quiet = last === 'pointer';
  el.focus({ preventScroll: true });
  write(el, quiet ? 'app-quiet' : 'app');
}

/** Whether the app put the focus on `el` itself (`handFocus`), and nobody has moved it there since. */
export const handedFocus = (el: Element): boolean => el instanceof HTMLElement && !!el.dataset.focusFrom?.startsWith('app');

/** For what `handFocus` is given. */
export const QUIET_FOCUS = 'data-[focus-from=app-quiet]:outline-none';
