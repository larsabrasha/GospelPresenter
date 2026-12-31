import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { letterKeyOff, setLetterKeys, shortcutWorks } from '../src/ui/letterKeys.ts';

const press = (key: string, held: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...held });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

describe('one-character shortcuts', () => {
  it('are on until they are turned off, and on again after', () => {
    const first = letterKeyOff(press('n'));
    setLetterKeys(false);
    const turnedOff = letterKeyOff(press('n'));
    setLetterKeys(true);

    expect([first, turnedOff, letterKeyOff(press('n'))]).toEqual([false, true, false]);
  });

  it.each(['n', 'B', '3', '.', ',', '/', '?'])('turned off, %s is off', (key) => {
    setLetterKeys(false);

    expect(letterKeyOff(press(key))).toBe(true);
  });

  it.each(['ArrowRight', 'Enter', 'Escape', ' ', 'PageDown', 'Delete', 'F5'])('turned off, "%s" still works', (key) => {
    setLetterKeys(false);

    expect(letterKeyOff(press(key))).toBe(false);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])('turned off, a letter with %o still works', (held) => {
    setLetterKeys(false);

    expect(letterKeyOff(press('k', held))).toBe(false);
  });

  it('turned off, the shortcuts shown are those that work', () => {
    setLetterKeys(false);

    expect(['g s', 'B', ',', ' ', 'PageDown', 'Ctrl+K', 'F5'].filter(shortcutWorks)).toEqual([' ', 'PageDown', 'Ctrl+K', 'F5']);
  });
});
