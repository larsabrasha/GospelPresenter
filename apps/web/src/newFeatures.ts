// Which of the new features not approved yet are on (docs/new-features.md). The server says it, in `/api/auth/state`;
// nothing in the address or the browser's storage does. The answer is not kept on the device yet (issue 176): every page
// starts with them off, and one started without a network has them off until the server has answered.
import { useSyncExternalStore } from 'react';
import { NEW_FEATURES, type AuthState, type NewFeatureList, type NewFeatureName } from '@gp/core';
import { api } from './auth/api.ts';

let on: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

/** The latest question's number: an older one's answer that arrives after it is let go. */
let latest = 0;

/** Asks the server. No answer (no network, an error) changes nothing; an older server's answer names none. */
async function ask(): Promise<void> {
  const mine = ++latest;
  const r = await api<AuthState>('GET', '/api/auth/state').catch(() => null);
  if (!r || r.error || mine !== latest) return;
  const names = r.body?.newFeatures;
  on = new Set(Array.isArray(names) ? names : []);
  for (const fn of listeners) fn();
}

/**
 * Asks at the start, and again when the network comes back and when the page is shown again, so a page left open does
 * not keep an old answer. With an empty list there is nothing to ask. Once per window; `list` is the tests' own.
 */
export function installNewFeatures(list: NewFeatureList = NEW_FEATURES): void {
  if (!Object.keys(list).length) return;
  void ask();
  addEventListener('online', () => void ask());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void ask());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Whether the new feature `name` is on here, drawn again when the server answers: `useNewFeature('name') && <Button />`. */
export function useNewFeature(name: NewFeatureName): boolean {
  const isOn = () => on.has(name);
  return useSyncExternalStore(subscribe, isOn, isOn);
}
