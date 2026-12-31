// What the keyboard did with the focus (PLAT-R26), written on the element as `data-focus-from`: `tab`, the Tab key moved
// it there; `app`, the app itself did, in the place of a button that went as it was pressed. `:focus-visible` alone does
// not tell: Chromium turns it on for a slide clicked long ago as soon as any key is pressed, and who presents clicks a
// slide and goes on with the arrows. A press on the element takes it away; a dialog closed gives the focus back with it.

/** The last thing used: Tab, another key, or a press of the mouse or a finger. */
let last: 'tab' | 'key' | 'pointer' = 'key';

/** Follows the focus; called once, as the app starts. */
export function installFocusFrom(): void {
  addEventListener(
    'keydown',
    (e) => {
      // A button is pressed once by a key, however long it is held: the browser presses it again for every repeat of ↵,
      // also one that got the focus meanwhile, and Starta held would be Avsluta and then the question's yes.
      if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) e.preventDefault();
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      last = e.key === 'Tab' && !e.ctrlKey && !e.metaKey ? 'tab' : 'key'; // ⌥Tab is Safari's Tab to every button
    },
    true,
  );
  addEventListener(
    'pointerdown',
    (e) => {
      last = 'pointer';
      if (e.target instanceof Element) e.target.closest('[data-focus-from]')?.removeAttribute('data-focus-from');
    },
    true,
  );
  // Back from another window the focus comes anew: Tab did not move it.
  addEventListener('blur', (e) => e.target === window && (last = 'key'));
  document.addEventListener('focusin', (e) => last === 'tab' && e.target instanceof HTMLElement && (e.target.dataset.focusFrom = 'tab'), true);
}

const from = (el: EventTarget | null) => (el instanceof HTMLElement ? el.dataset.focusFrom : undefined);

/** Whether Tab moved the focus to `el`. */
export const reachedByTab = (el: EventTarget | null): boolean => from(el) === 'tab';

/** Whether the app put the focus on `el` itself (`handFocus`), and neither Tab nor a press has since. */
export const handedFocus = (el: EventTarget | null): boolean => from(el) === 'app';

/** The keys have moved on from the slide Tab reached (an arrow, a number): it is not what ↵ shows any more. */
export const leaveTab = (el: EventTarget | null): void => {
  if (el instanceof HTMLElement && reachedByTab(el)) delete el.dataset.focusFrom;
};

/**
 * Hands the focus to `el`, in the place of a button that went as a key pressed it; nothing scrolls. Not after a press of
 * the mouse or a finger, a dialog's button too: the focus would be there unseen, and the next ↵ press it.
 */
export function handFocus(el: HTMLElement | null): void {
  if (!el || last === 'pointer' || document.activeElement !== document.body) return;
  el.focus({ preventScroll: true });
  el.dataset.focusFrom = 'app';
}
