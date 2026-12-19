// The demo's Bibles (docs/demo.md): seven books of two translations, served beside it (scripts/demo-bibles.mjs), imported
// through the app's own Bible import the first time the Bible picker is used with none, so nothing is fetched before.
import { bibleId } from '@gp/core';
import { useEffect, useState } from 'react';
import { useDb } from '../db/react.tsx';
import { language } from '../i18n.ts';
import { DEMO } from './demo.ts';

/** The files under `bibles/`, each imported once: each one's language, and the abbreviation the import gives it. */
const BIBLES = [
  ['sv', 'SV1917', 'sv1917.zip'],
  ['en', 'WEBC', 'eng-web.zip'],
] as const;

/** The Bible the demo's picker opens with: the page's language's, the one its reading is (demoTexts.ts). */
export const demoBible = () => bibleId(BIBLES.find(([l]) => l === language())?.[1] ?? 'WEBC');

/** The files, the page's language's first: listed before the wait ends, so the picker never opens on the other. */
const files = () => BIBLES.toSorted(([l]) => (l === language() ? -1 : 1)).map(([, , file]) => file);

let importing: Promise<void> | null = null;
let running = false;

/**
 * Whether the demo is fetching and importing its Bibles now: the picker, `active` with `none` installed, starts it once
 * a page, and it lasts until the last is in, so the picker never opens on the first alone. Elsewhere, and after, false.
 */
export function useDemoBibles(none: boolean, active: boolean): boolean {
  const db = useDb();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!DEMO || !active) return;
    if (none && !importing) {
      running = true;
      importing = (async () => {
        for (const file of files()) {
          const res = await fetch(`${import.meta.env.BASE_URL}bibles/${file}`);
          if (res.ok) await db.importBible(new Uint8Array(await res.arrayBuffer()));
        }
      })()
        .catch(() => {
          importing = null; // offline at the first use: the next opening tries again
        })
        .finally(() => {
          running = false;
        });
    }
    if (importing) void importing.then(() => setDone(true));
  }, [db, none, active]);
  return DEMO && active && (none || running) && !done;
}
