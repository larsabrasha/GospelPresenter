import { CLIENT_ERROR_LIMITS, reportText, safeError, safePath, type ClientErrorReport, type ReportNumbers } from '@gp/core';
import { storedSession } from './auth/session.ts';
import { sendReport } from './errorQueue.ts';
import { appCommit } from './version.ts';
import { note } from './report/trail.ts';

// An error nothing caught, sent to the server's log so it can be seen later (docs/cloudflare.md, "Logs"), and not
// only in the device's console. Only while signed in (the server asks for a session); each error once, and at
// most a few in a page's life, so a loop of errors does not flood the log. One that cannot be sent waits for the
// network (errorQueue.ts), and its sending fails quietly. An error's own
// text may quote a song or a name, so it never leaves the device: what is sent is what kind of error it was and where
// in the code (safe-error.ts).

const sent = new Set<string>();

/** The report for an error: what kind and where in the code, the page's path without its ids and codes, and what `numbers` counts. */
export function reportOf(error: unknown, where: string, version: string | null, numbers?: ReportNumbers): ClientErrorReport {
  // A number that is none (a video's unknown length) has no JSON: left out.
  const counted = numbers && Object.fromEntries(Object.entries(numbers).filter(([, n]) => Number.isFinite(n)));
  return {
    ...reportText(safeError(error)),
    where: safePath(where),
    version: version?.slice(0, CLIENT_ERROR_LIMITS.version) ?? null,
    ...(counted && { numbers: counted }),
  };
}

/** Sends `error` to the server's log, once per error and at most `perLoad` in this page's life. */
export function reportClientError(error: unknown, numbers?: ReportNumbers) {
  // The error's own words, for a bug report's steps (docs/bug-reports.md), signed in or not: they stay in this page
  // until the user has seen them and sends them.
  note('error', error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  if (!storedSession()) return;
  const report = reportOf(error, location.pathname, appCommit(), numbers);
  const once = `${report.message}\n${report.stack}`;
  if (sent.has(once) || sent.size >= CLIENT_ERROR_LIMITS.perLoad) return;
  sent.add(once);
  sendReport(report);
}
