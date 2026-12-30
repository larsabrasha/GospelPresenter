import { z } from 'zod';

// An error the app caught nothing for, sent by the client to the server's log (Lars, 2026-11-04: so it can be seen
// later, not only in a phone's console). Cleaned by the client before it is sent and by the server before it is logged
// (safe-error.ts); an older client sends the error's own text, cut to these lengths. Longer is refused.

export const CLIENT_ERROR_LIMITS = { message: 500, stack: 4000, where: 300, version: 64, perLoad: 5 } as const;

/** A number a report may carry; one out of its bounds is left out, never a reason to refuse the report. */
const count = z.number().min(0).max(1e9).optional().catch(undefined);

/** What a report may count, each under a name of its own and a number: never a text. */
const numbersSchema = z.object({
  /** A sync that stood still (sync-stall.ts): how long, and how many changes wait. */
  minutes: count,
  pending: count,
  /** An import's video that was not decoded (media/video.ts): the MediaError, how far it loaded, its size and length. */
  mediaError: count,
  readyState: count,
  networkState: count,
  width: count,
  height: count,
  seconds: count,
  mb: count,
});
export type ReportNumbers = z.infer<typeof numbersSchema>;

export const clientErrorReportSchema = z.object({
  /** What it tells of: an error, which it is when not said or not known here, or the sync standing still and going again. */
  kind: z.enum(['error', 'sync-stalled', 'sync-resumed']).optional().catch('error'),
  /** What went wrong, `TypeError: null-property` (safe-error.ts); from an older client, as the error says it. */
  message: z.string().max(CLIENT_ERROR_LIMITS.message),
  /** Where in the code, when the error has a stack: `file.js:line:column`, a line each. */
  stack: z.string().max(CLIENT_ERROR_LIMITS.stack).nullable(),
  /** The page's path, its ids and codes as `*`; without its query or fragment (an invite's token is in the fragment). */
  where: z.string().max(CLIENT_ERROR_LIMITS.where),
  /** The commit the app was built from, when the build knows it. */
  version: z.string().max(CLIENT_ERROR_LIMITS.version).nullable(),
  numbers: numbersSchema.optional().catch(undefined),
  /** How long ago it happened as it was sent, for one that waited for the network: the log's time less this is when. */
  ageMs: z.number().int().min(0).max(8 * 24 * 60 * 60_000).optional().catch(undefined),
});

export type ClientErrorReport = z.infer<typeof clientErrorReportSchema>;
