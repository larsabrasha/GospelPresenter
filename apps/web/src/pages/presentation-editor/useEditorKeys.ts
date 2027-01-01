import type { SlideAt } from '@gp/core';
import { useEffect } from 'react';
import type { PageCommand, PageControl, PageEvent } from '../../live/pageState.ts';
import { handedFocus, leaveTab, reachedByTab } from '../../ui/focusFrom.ts';
import { usePageKeys } from '../../ui/shortcuts.ts';
import { placedSlides, slideAcross } from './slideGridNav.ts';

/** How long typed digits wait for the next one before they are forgotten: a second, as a TV's remote (Lars, 2026-11-25). */
const TYPED_MS = 1000;

/**
 * The presentation page's keys (spec 03 section 6, spec 04 "Keyboard shortcuts during live"), as ProPresenter's: never
 * behind a dialog (PRES-R37), never a held key repeating, never in a text field (ui/shortcuts.ts). What each key does
 * is the core's (`pageEventView`, crates/gp-core/src/page_state.rs, which says what each event is), the same on every
 * shell; this turns a key into its event, does the command the core answers with (`onCommand`), and keeps what only
 * the screen knows: which slide stands above another (↑ ↓, as Finder's icons), where the focus is (whether ↵ is the
 * page's), and how long a number typed waits.
 */
export function useEditorKeys(o: {
  ticking: boolean;
  page: PageControl;
  /** The slide shown while presenting, where ↑ ↓ start from when nothing is made ready. */
  shown: SlideAt | null;
  onCommand: (command: PageCommand) => void;
}): void {
  const { page } = o;
  const typed = page.state.typed;
  useEffect(() => {
    if (!typed) return;
    const timer = setTimeout(() => page.send({ type: 'clearTyped' }), TYPED_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new number typed starts the wait again; `page` is new every render
  }, [typed]);
  usePageKeys((e) => {
    // Avsluta, where the app put the focus as a key pressed Starta: ↵ and Space are never its own there (PLAT-R26).
    if (page.state.presenting && (e.key === 'Enter' || e.key === ' ') && handedFocus(e.target)) e.preventDefault();
    if (o.ticking) return;
    // The core's answer: its command done, and the key kept from the browser only when it was the page's.
    const send = (event: PageEvent) => {
      const { command, handled } = page.send(event);
      if (command) o.onCommand(command);
      if (handled) e.preventDefault();
      if (handled && page.state.presenting && MOVES.has(event.type)) leaveTab(e.target);
    };
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
    const command = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
    if (plain && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      // ↑ ↓ a row as the slides stand; where they stand in one column (a phone), the same as ← →.
      e.preventDefault();
      const from = page.state.picked ?? o.shown;
      const key = slideAcross(placedSlides(), from && `${from.itemId}/${from.partIndex}`, e.key === 'ArrowDown' ? 1 : -1);
      // Past the first row or the last of the one item shown: the slide before or after, into the item beside it.
      if (!key) return send({ type: 'pick', delta: e.key === 'ArrowDown' ? 1 : -1 });
      const [itemId, part] = key.split('/') as [string, string];
      return send({ type: 'pickAt', itemId, partIndex: Number(part) });
    }
    const plainKeys: Record<string, PageEvent> = {
      ArrowRight: { type: 'pick', delta: 1 },
      ArrowLeft: { type: 'pick', delta: -1 },
      PageDown: { type: 'clicker', delta: 1 },
      PageUp: { type: 'clicker', delta: -1 },
      ' ': { type: 'step', delta: 1 },
      b: { type: 'black' },
      B: { type: 'black' },
      '.': { type: 'black' },
    };
    // A phone's Markera: Space is the focused button's own click, as on a computer, not the next slide (PRES-R44).
    if (plain && e.key === ' ' && ownSpace(e.target)) return;
    if (plain && !e.shiftKey && plainKeys[e.key]) return send(plainKeys[e.key]!);
    // ⌥↑ ⌥↓ move the selected item one place: the keyboard's way to do what the drag handle does.
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return send({ type: 'move', delta: e.key === 'ArrowUp' ? -1 : 1 });
    // F5, as PowerPoint's, and ⌥⌘P, as Keynote's Spela upp: Starta presentation. F5 never reloads this page, so a slip
    // of it while presenting does not start the page over.
    if (e.key === 'F5' || ((e.metaKey || e.ctrlKey) && e.altKey && !e.shiftKey && e.code === 'KeyP')) {
      e.preventDefault();
      return send({ type: 'start' });
    }
    // ⌘↑ ⌘↓ (Ctrl on Windows): the item before or after.
    if (command && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return send({ type: 'item', delta: e.key === 'ArrowDown' ? 1 : -1 });
    // ⌘. or Ctrl+., the Mac's "stop": Avsluta presentation, which asks first (PresentationBar's `end`).
    if (command && e.key === '.') {
      e.preventDefault();
      return send({ type: 'end' });
    }
    if (!plain) return;
    if (e.key === 'a') return send({ type: 'add' });
    if (e.key === 'Delete') return send({ type: 'delete' });
    if (/^[0-9]$/.test(e.key)) return send({ type: 'digit', digit: Number(e.key) });
    if (e.key === 'Escape') return send({ type: 'escape' });
    if (e.key === 'Enter') {
      // Tab to a slide or a button, and ↵ is that one's own click: the slide shown, the button pressed (PLAT-R26). A
      // row of the running order is the page's still.
      if (e.target instanceof Element && reachedByTab(e.target) && e.target.matches('button, a') && !e.target.matches(ROW)) return;
      return send({ type: 'enter', onPage: onPage(e.target) });
    }
  });
}

/** A running order's row. */
const ROW = '[data-item-id] [aria-pressed]';

/**
 * A button of select mode (RunningOrder's `data-ticking`) that Space presses. A row only when Tab reached it: one tapped
 * to tick it keeps the focus unseen, and Space is then a clicker's still.
 */
const ownSpace = (target: EventTarget | null) => target instanceof Element && target.matches('[data-ticking] button') && (reachedByTab(target) || !target.matches(ROW));

/** The keys that move what is shown or made ready: after one, ↵ is the page's again, not the slide's Tab went to. */
const MOVES = new Set<PageEvent['type']>(['pick', 'pickAt', 'clicker', 'step', 'digit', 'item']);

/**
 * The page itself, a running order's row, a slide, or Avsluta where the app put the focus as Starta was pressed: where ↵
 * is the page's, not a focused button's.
 */
const onPage = (target: EventTarget | null) =>
  target === document.body || (target instanceof Element && (target.matches(`${ROW}, [data-current]`) || handedFocus(target)));
