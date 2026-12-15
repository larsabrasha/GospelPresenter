import { useEffect } from 'react';
import type { Db } from '../db/db.ts';
import type { LiveChannel } from './live.ts';

/**
 * Tells this device's database what this window presents, so it fetches that presentation's files whole, at once and
 * quietly (docs/media-and-files.md, "Which files a device keeps"); until then a picture shows as its thumbnail. The
 * operator's window and a kiosk both present, so both call it.
 */
export function usePresentedFiles(live: LiveChannel, db: Db) {
  useEffect(() => {
    let last: string | null | undefined;
    return live.subscribe((p) => {
      if (p.presentationId !== last) void db.present((last = p.presentationId));
    });
  }, [live, db]);
}
