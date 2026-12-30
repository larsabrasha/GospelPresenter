import { clientErrorReportSchema, randomId, type ClientErrorReport } from '@gp/core';
import { api } from './auth/api.ts';
import { ERROR_QUEUE_KEY, storedSession } from './auth/session.ts';
import { DEMO } from './demo/demo.ts';

// The reports of errors that could not be sent yet (docs/bug-reports.md, "Errors sent later"): what goes wrong while
// the network is away is what one wants to know afterwards. A report is what clientErrors.ts makes, already without an
// error's own text, kept in localStorage until the server takes it. Everything here fails quietly.

const MOST = 10;
const KEPT_MS = 7 * 24 * 60 * 60_000;
/** The longest wait once the server is reached again, so a church's devices do not all send at the same moment. */
const SPREAD_MS = 30_000;
/** Before what could not be sent is tried again by itself: this at first, and never longer than the other (and half as much more, by chance). */
const RETRY_MS = 60_000;
const RETRY_MOST_MS = 30 * 60_000;

interface Kept {
  id: string;
  /** Whose it was, in which organisation: sent as no other, and to no other. */
  userId: string;
  orgId: string;
  /** When, by this device's clock. */
  at: number;
  report: ClientErrorReport;
}

type Who = Pick<Kept, 'userId' | 'orgId'>;
/** Who is signed in, and where; null when no one is. */
function signedIn(): Who | null {
  const me = storedSession()?.me;
  return me ? { userId: me.userId, orgId: me.orgId } : null;
}
const same = (a: Partial<Who> | null, b: Who) => a?.userId === b.userId && a.orgId === b.orgId;

/** The reports kept, oldest first: those of the one who is signed in, in this organisation, and not too old. */
function kept(who: Who): Kept[] {
  const text = localStorage.getItem(ERROR_QUEUE_KEY);
  let list: unknown;
  try {
    list = text && JSON.parse(text);
  } catch {
    // broken: begun again
  }
  if (!Array.isArray(list)) return [];
  const from = Date.now() - KEPT_MS;
  return (list as Partial<Kept>[]).filter((k): k is Kept => same(k, who) && typeof k.at === 'number' && k.at > from && clientErrorReportSchema.safeParse(k.report).success);
}

/** Full, the oldest stay: the first error is most often the cause of the rest. */
function keep(list: Kept[]) {
  if (list.length) localStorage.setItem(ERROR_QUEUE_KEY, JSON.stringify(list.toSorted((a, b) => a.at - b.at).slice(0, MOST)));
  else localStorage.removeItem(ERROR_QUEUE_KEY);
}

/** Sends one, saying how old it is; whether to try it again later: the network, or the server's answer, may be another then. */
async function refused({ at, report }: Kept): Promise<boolean> {
  try {
    const { status } = await api('POST', '/api/client-errors', { ...report, ageMs: Math.max(0, Date.now() - at) });
    return status === 401 || status === 429 || status >= 500;
  } catch {
    return true;
  }
}

/**
 * Sends what is kept, one at a time and the oldest first; false when some of it is to be tried again later. Each stays in
 * the storage until it is answered: a page closed as it waits for a silent network loses nothing.
 */
async function sendAll(): Promise<boolean> {
  for (;;) {
    const who = signedIn();
    if (!who) return true;
    const list = kept(who);
    keep(list); // another's, and those too old, are let go
    const first = list[0];
    if (!first) return true;
    const again = await refused(first);
    // Signed out meanwhile, or in as another or to another organisation: what is kept is not this one's to change.
    if (!same(signedIn(), who)) return true;
    if (again) return false;
    keep(kept(who).filter((k) => k.id !== first.id));
  }
}

/**
 * `fn` in one tab at a time, false at once in the others, so two never send the same. Over http the browser has no
 * locks: there two tabs may now and then, and one closed between the server's answer and its hearing it may anywhere.
 */
async function inOneTab(fn: () => Promise<boolean>): Promise<boolean> {
  const locks = navigator.locks as LockManager | undefined;
  return locks ? locks.request(ERROR_QUEUE_KEY, { ifAvailable: true }, (lock) => (lock ? fn() : false)) : fn();
}

let sending = false;
/** Tries in a row that left something, and the next one. */
let failed = 0;
let next: ReturnType<typeof setTimeout> | undefined;

/** Sends what is kept, and what is left again after a while: a minute at first, then twice as long each time, so a server in trouble is not asked more for it. */
async function sendKept() {
  if (sending) return;
  sending = true;
  clearTimeout(next);
  try {
    if (await inOneTab(sendAll)) failed = 0;
    else next = setTimeout(() => void sendKept(), Math.min(RETRY_MS * 2 ** failed++, RETRY_MOST_MS) * (1 + Math.random() / 2));
  } catch {
    // no storage: nothing kept
  } finally {
    sending = false;
  }
}

/** Sends a report now, or as soon as the server can be reached again. Only while signed in: the server asks for a session. */
export function sendReport(report: ClientErrorReport) {
  const who = signedIn();
  if (DEMO || !who) return;
  const one: Kept = { id: randomId(), ...who, at: Date.now(), report };
  try {
    keep([...kept(who), one]);
  } catch {
    void refused(one); // no storage: this one try
    return;
  }
  void sendKept();
}

/** Follows whether the server is reached (`DbStatus.connected`): what is kept is sent a while after each time it is again. */
export function sendKeptOnContact(): (connected: boolean) => void {
  let was = false;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  return (connected) => {
    if (connected && !was) {
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        failed = 0; // also for one that still hangs: what it leaves is tried again in a minute
        void sendKept();
      }, Math.random() * SPREAD_MS);
    }
    was = connected;
  };
}
