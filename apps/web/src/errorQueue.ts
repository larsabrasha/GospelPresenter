import { clientErrorReportSchema, type ClientErrorReport } from '@gp/core';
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

interface Kept {
  /** The organisation it happened in: sent to no other. */
  orgId: string;
  /** When, by this device's clock. */
  at: number;
  report: ClientErrorReport;
}

/** The reports kept, oldest first: those whose organisation is still the one signed in to, and not too old. */
function kept(orgId: string): Kept[] {
  const text = localStorage.getItem(ERROR_QUEUE_KEY);
  let list: unknown;
  try {
    list = text && JSON.parse(text);
  } catch {
    // broken: begun again
  }
  if (!Array.isArray(list)) return [];
  const from = Date.now() - KEPT_MS;
  return (list as Partial<Kept>[]).filter((k): k is Kept => k?.orgId === orgId && typeof k.at === 'number' && k.at > from && clientErrorReportSchema.safeParse(k.report).success);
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

let sending = false;

/**
 * Sends what is kept, one at a time and the oldest first, until one is to be tried again later. Each is taken out before
 * it is sent and put back if it was not taken, so two tabs seldom send the same.
 */
async function sendKept() {
  if (sending) return;
  sending = true;
  try {
    for (;;) {
      const orgId = storedSession()?.me.orgId;
      if (!orgId) return;
      const [first, ...rest] = kept(orgId);
      keep(rest);
      if (!first) return;
      if (!(await refused(first))) continue;
      // Signed out meanwhile, or in to another organisation: it is let go, as the others were.
      if (storedSession()?.me.orgId === orgId) keep([first, ...kept(orgId)]);
      return;
    }
  } catch {
    // no storage: nothing kept
  } finally {
    sending = false;
  }
}

/** Sends a report now, or as soon as the server can be reached again. Only while signed in: the server asks for a session. */
export function sendReport(report: ClientErrorReport) {
  const orgId = storedSession()?.me.orgId;
  if (DEMO || !orgId) return;
  const one: Kept = { orgId, at: Date.now(), report };
  try {
    keep([...kept(orgId), one]);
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
      waiting = setTimeout(() => void sendKept(), Math.random() * SPREAD_MS);
    }
    was = connected;
  };
}
