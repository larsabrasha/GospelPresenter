// The demo's Bibles (docs/demo.md): public-domain translations served beside it (scripts/demo-bibles.mjs), imported
// through the app's own Bible import the first time the Bible picker is used with none, so nothing is fetched before.
import { useEffect, useState } from 'react';
import { useDb } from '../db/react.tsx';
import { DEMO } from './demo.ts';

/** The files under `bibles/`, each imported once. */
const BIBLES = ['eng-web_usfm.zip'];

let importing: Promise<void> | null = null;

/**
 * Whether the demo is fetching and importing its Bibles now: the picker, `active` with `none` installed, starts it once
 * a page. Elsewhere, and once a Bible is there, false.
 */
export function useDemoBibles(none: boolean, active: boolean): boolean {
  const db = useDb();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!DEMO || !none || !active) return;
    importing ??= (async () => {
      for (const file of BIBLES) {
        const res = await fetch(`${import.meta.env.BASE_URL}bibles/${file}`);
        if (res.ok) await db.importBible(new Uint8Array(await res.arrayBuffer()));
      }
    })().catch(() => {
      importing = null; // offline at the first use: the next opening tries again
    });
    void importing.then(() => setDone(true));
  }, [db, none, active]);
  return DEMO && none && active && !done;
}
