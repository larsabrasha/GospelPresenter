import { useSyncExternalStore } from 'react';

// Kortkommandon med ett tecken (issue 82, PLAT-R29; WCAG 2.1.4): the shortcuts that are one letter, number or sign can be
// turned off, for whoever speaks to the computer, where each word said is typed, or hits keys by mistake. A choice of the
// device, as the theme, on at first. The arrows, ↵, Space, Escape, Page Up and Down, Delete, F5 and those with ⌘, Ctrl or
// ⌥ are never off.

const KEY = 'gp.letterKeys';
const listeners = new Set<() => void>();

function letterKeysOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setLetterKeys(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '0');
  } catch {
    // Storage refused: it stays as it was.
  }
  listeners.forEach((l) => l());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** The choice, read again when it is switched. */
export const useLetterKeys = () => useSyncExternalStore(subscribe, letterKeysOn);

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/** Whether a press is a one-character shortcut that is turned off: a letter, a number or a sign alone, not Space. */
export const letterKeyOff = (e: Press) => e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !letterKeysOn();

/** Whether a shortcut written as ShortcutHelp's keys (`n`, `g s`, `Ctrl+K`) does anything now. */
export const shortcutWorks = (spec: string) => spec.split(' ')[0]!.length !== 1 || letterKeysOn();
