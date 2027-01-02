// How the sync stands, in words, and whether the bar should show it (docs/layout-2-0.md, "The start page and the bar"):
// the core's `syncStatus`; the words are the web's.
import { syncStatus as coreSyncStatus, type SyncStatus } from '@gp/core/core';
import type { DbStatus } from '../db/protocol.ts';
import { isHostWindow } from '../hostWindow.ts';
import { t } from '../i18n.ts';
import { fun, funPick } from './playful.ts';
import { useHeldFor } from './useHeldFor.ts';

/** A text of the core's, by its code. */
type StatusText = SyncStatus['texts'][number];

/** The core's word on the sync as `s` has it, `waitedLong` once `waiting` has held for the grace. */
function syncStatus(s: DbStatus | null, waitedLong: boolean): SyncStatus {
  const stopped = s?.updateRequired ? 'update-required' : (s?.authError ?? null);
  return coreSyncStatus({
    pending: s?.pending ?? 0,
    stopped,
    connected: s?.connected ?? true,
    unreachable: s?.unreachable ?? false,
    busy: s?.syncing ?? false,
    fault: s?.fault ?? null,
    failing: s?.failing ?? false,
    waitedLong,
  });
}

/**
 * The words of a text of the core's, each key written out. A computer used without an account syncs with its own server
 * alone, so its window says saved, and where (issue 153); what is wrong it says as every device.
 */
function word(text: StatusText): string {
  switch (text.code) {
    case 'idle':
      return isHostWindow() ? t('status.idleHere') : funPick(t('status.idle'), [t('fun.idle1'), t('fun.idle2'), t('fun.idle3')]);
    case 'syncing':
      return isHostWindow() ? t('status.syncingHere') : t('status.syncing');
    case 'offline':
      return fun(t('status.offline'), t('fun.offline'));
    case 'failing':
      return t('status.failing');
    case 'keptOne':
      return t('status.keptOne');
    case 'kept':
      return t('status.kept', { n: text.n });
    case 'error':
      return t('status.error');
    case 'authNeeded':
      return t('status.authNeeded');
    case 'pendingOne':
      return t('status.pendingOne');
    case 'pending':
      return t('status.pending', { n: text.n });
  }
}

/**
 * What the profile menu says of the sync, and whether something is wrong: an update needed, or offline or changes
 * waiting past the grace (`waitedLong`). Only then does the bar show the cloud; a page just loaded has not
 * connected yet, and is not offline for that (Lars, 2026-11-05), nor is one slow to connect: Offline only once a try to
 * connect has failed (`unreachable`; Lars, 2026-11-25). Signed out, the yellow line under the bar says so
 * with its button (Shell.tsx), and the bar and the columns' foot only count the changes that wait (Lars, 2026-11-07:
 * it was said three times at once). `short` is for the bar, which has no room for a server that fails and the changes
 * kept here; `quiet` is no connection or a failing server with nothing waiting, which the bar alone says.
 */
export function syncState(s: DbStatus, waitedLong: boolean): { problem: boolean; text: string; short: string; quiet: boolean } {
  const { problem, texts } = syncStatus(s, waitedLong);
  // What is wrong, then the changes that wait for it to be put right.
  const words = texts.map(word);
  const text = words.join(' · ');
  const first = texts[0]?.code;
  return { problem, text, short: first === 'failing' ? words[0]! : text, quiet: texts.length === 1 && (first === 'offline' || first === 'failing') };
}

/** Whether the grace applies to `s` (`useWaitedLong`). */
export const syncWaiting = (s: DbStatus | null) => !!s && syncStatus(s, false).waiting;

/** What needs the person's attention, if anything (the yellow line, Shell.tsx). */
export const syncNotice = (s: DbStatus | null) => (s ? syncStatus(s, false).notice : null);

/**
 * Whether `waiting` has held for the grace (the core's): what waits a moment, as a page connecting after it loads, is
 * not shown as a problem, and so does not flash by.
 */
export function useWaitedLong(waiting: boolean): boolean {
  return useHeldFor(waiting, syncStatus(null, false).graceMs);
}

/** A user's initials for their picture until there are pictures: "Anna Andersson" is "AA". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  return letters.map((w) => [...w][0]!.toLocaleUpperCase()).join('') || '?';
}
