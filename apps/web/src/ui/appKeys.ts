import { useEffect, useEffectEvent, useRef } from 'react';
import { navigate, type Route } from './router.ts';
import { isTextEntry } from './shortcuts.ts';
import { letterKeyOff } from './letterKeys.ts';
import { note } from '../report/trail.ts';
import type { TextKey } from '../i18n.ts';

// The app's own keys, on every page and in Inställningar (Lars, 2026-11-05: the whole app by the keyboard): `g` and a
// letter goes to a section ("go to", as Gmail and GitHub have it: `a`, `b` and `n` are a page's own), `,` opens
// Inställningar, `/` the page's search, and `n` in Inställningar a list's + (the start page has its own `n`). The
// desktop app's menu bar sends the same as commands (⌘1–⌘7, ⌘,, ⌘F, ⌘N, ⌘[, ⌥⌘P), which a browser keeps for itself.

/**
 * The sections `g` goes to, in order (the desktop app's menu bar has them as ⌘1–⌘7, apps/desktop/src/menu.ts): the one
 * list the keys, the command palette and the help of shortcuts all read.
 */
export const SECTIONS = [
  { letter: 'p', page: 'presentations', text: 'shortcuts.goPresentations' },
  { letter: 's', page: 'songs', text: 'shortcuts.goSongs' },
  { letter: 'b', page: 'bibles', text: 'shortcuts.goBibles' },
  { letter: 'i', page: 'images', text: 'shortcuts.goImages' },
  { letter: 'l', page: 'audios', text: 'shortcuts.goAudios' },
  { letter: 'v', page: 'videos', text: 'shortcuts.goVideos' },
  { letter: 'e', page: 'customSlides', text: 'shortcuts.goSlides' },
] as const satisfies readonly { letter: string; page: Route['page']; text: TextKey }[];

const sectionOf = (letter: string) => SECTIONS.find((s) => s.letter === letter);

/** What a key or a choice in the menu bar does. */
export type AppCommand = `go:${string}` | 'settings' | 'search' | 'new' | 'newSong' | 'back' | 'start' | 'end' | 'black' | 'help' | 'report' | 'account';

/** How long `g` waits for its letter. */
const SEQUENCE_MS = 1500;

/** The open dialog on top, or null: Inställningar is one, as a page (`data-page-dialog`). */
function topDialog(): Element | null {
  const all = document.querySelectorAll('[aria-modal="true"]');
  return all[all.length - 1] ?? null;
}

/**
 * Whether a dialog waits for what takes the window elsewhere (`data-locked`, UseAccount.tsx): the menu bar and ⌘K then
 * open nothing, as what is written there would go with the page.
 */
export const dialogLocked = () => document.querySelector('[data-locked]') !== null;

/** The topmost layer's visible elements that match `selector`: the dialog on top, else the page. */
function visibleIn(selector: string): HTMLElement[] {
  const root = topDialog() ?? document;
  return [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getClientRects().length > 0);
}

/**
 * Runs a command. `start`, `end` and `black` are the presentation page's own, `help` ShortcutHelp's, `account` the
 * dialog's of a computer used without one (UseAccount.tsx) (`useAppCommand`).
 */
export function runCommand(command: AppCommand): void {
  note('command', command);
  if (command.startsWith('go:')) {
    const section = sectionOf(command.slice(3));
    const route = section && ({ page: section.page } as Route);
    if (route) navigate(route);
  } else if (command === 'settings') navigate({ page: 'admin' });
  else if (command === 'search') {
    // The page's own, after Inställningar's list and its search.
    const field = visibleIn('input[type="search"], [role="searchbox"]').at(-1);
    field?.focus();
    if (field instanceof HTMLInputElement) field.select();
  } else if (command === 'new') visibleIn('[data-new]')[0]?.click();
  else if (command === 'newSong') {
    // Sånger's +, once Inställningar has drawn it.
    navigate({ page: 'songs' });
    const until = Date.now() + 2000;
    const press = () => {
      const plus = visibleIn('[data-new]')[0];
      if (plus) plus.click();
      else if (Date.now() < until) setTimeout(press, 50);
    };
    setTimeout(press);
  }
  else if (command === 'back') history.back();
  else for (const fn of handlers.get(command) ?? []) fn();
}

const handlers = new Map<AppCommand, Set<() => void>>();

/** A page's part of a command, while it is mounted. */
export function useAppCommand(command: AppCommand, fn: () => void): void {
  const run = useEffectEvent(fn);
  useEffect(() => {
    const set = handlers.get(command) ?? new Set();
    handlers.set(command, set);
    const own = () => run();
    set.add(own);
    return () => void set.delete(own);
  }, [command]);
}

/** The keys above, and the menu bar's commands; mounted once, in the signed-in app. */
export function useAppKeys(): void {
  /** When `g` was pressed, waiting for its letter; 0 for not. */
  const waiting = useRef(0);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target) || letterKeyOff(e)) return;
    // A dialog over the page has its own keys, and so has an open menu; only Inställningar, a page, lets these through.
    const top = topDialog();
    if ((top && !top.hasAttribute('data-page-dialog')) || document.querySelector('[role="menu"]')) return;
    const key = e.key.toLowerCase();
    let command: AppCommand | null = null;
    if (waiting.current && e.timeStamp - waiting.current < SEQUENCE_MS) {
      waiting.current = 0;
      if (sectionOf(key)) command = `go:${key}`;
      else return;
    } else if (key === 'g') {
      // Not while presenting: a slip of `g` must not turn the live page's B (black) into Biblar.
      if (document.querySelector('[data-testid="live-panel"]')) return;
      waiting.current = e.timeStamp;
      e.preventDefault();
      e.stopPropagation();
      return;
    } else if (key === ',') command = 'settings';
    else if (key === '/') command = 'search';
    else if (key === 'n' && top) command = 'new';
    if (!command) return;
    e.preventDefault();
    e.stopPropagation();
    runCommand(command);
  });
  useEffect(() => {
    // In the capture phase: Inställningar's dialog keeps its keys from the page's listeners.
    addEventListener('keydown', onKey, true);
    const offMenu = window.gpDesktop?.onMenu?.((command) => !dialogLocked() && runCommand(command as AppCommand));
    return () => {
      removeEventListener('keydown', onKey, true);
      offMenu?.();
    };
  }, []);
}
