import { useEffect, useState } from 'react';
import { api } from '../../auth/api.ts';
import { useDataReading, useDb } from '../../db/react.tsx';
import { watchBibles, type LanguageBibles } from '../../db/queries.ts';
import { DEMO } from '../../demo/demo.ts';
import { t } from '../../i18n.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Group, GROUP_ROW, OpeningRow, PopUp } from '../../ui/Group.tsx';
import { href } from '../../ui/router.ts';
import { languageName } from '../song-translations/languages.ts';

/**
 * Bibel i Följ med under Organisationens inställningar (issue 99, LIVE-R84), for an Admin: the Bible a guest reads in, one
 * for each language they may choose, the songs' own too. None is chosen from the start, and with no languages nothing of
 * it is seen. That the page is open to anyone, and who answers for it, always stands under it.
 */
export function WatchBibles() {
  const db = useDb();
  const trySave = useTrySave();
  const languages = useDataReading(watchBibles, [], ['org_settings', 'bibles']);
  const ownWay = useOwnWay(languages);
  if (!languages?.length) return null;
  const choose = (lang: string, bibleId: string | null) => void trySave(db.mutate('setWatchBible', { lang, bibleId }));
  return (
    <Group title={t('watchBibles.title')} footer={t('watchBibles.hint')}>
      {languages.map((l) =>
        l.bibles.length ? (
          <LanguageBible key={l.lang} {...l} ownWay={ownWay} onChoose={(id) => choose(l.lang, id)} />
        ) : (
          <OpeningRow key={l.lang} label={languageName(l.lang)} value={t('watchBibles.missing')} href={href({ page: 'bibles' })} />
        ),
      )}
    </Group>
  );
}

/** A language's row: its Bibles to choose between, and why one of them cannot be. */
function LanguageBible({ lang, bibles, chosen, ownWay, onChoose }: LanguageBibles & { ownWay: string[]; onChoose: (id: string | null) => void }) {
  const unusable = bibles.filter((b) => ownWay.includes(b.contentHash));
  const why = `watch-bible-${lang}`;
  return (
    <div>
      <label className={GROUP_ROW}>
        <span>{languageName(lang)}</span>
        <PopUp value={chosen ?? ''} aria-describedby={unusable.length ? why : undefined} onChange={(e) => onChoose(e.target.value || null)}>
          <option value="">{t('watchBibles.none')}</option>
          {bibles.map((b) => (
            <option key={b.id} value={b.id} disabled={unusable.includes(b) && b.id !== chosen}>
              {b.name}
            </option>
          ))}
        </PopUp>
      </label>
      {unusable.length > 0 && (
        <div id={why} className="px-4 pb-2.5 space-y-1 text-secondary text-stone-500 dark:text-stone-400">
          {unusable.map((b) => (
            <p key={b.id}>{t('watchBibles.ownWay', { name: b.name })}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The texts, by their hashes, that divide or order verses in their own way (BIBLE-R17), which no guest is ever shown.
 * The server tells, as it has every text and a device may have none; not reached, nothing is said of it.
 */
function useOwnWay(languages: LanguageBibles[] | undefined): string[] {
  const [ownWay, setOwnWay] = useState<string[]>([]);
  const texts = languages?.flatMap((l) => l.bibles.map((b) => b.contentHash)).join();
  useEffect(() => {
    if (!texts || DEMO) return;
    let gone = false;
    api<{ hashes: string[] }>('GET', '/api/bibles/own-way').then(
      (r) => !gone && !r.error && setOwnWay(r.body.hashes),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [texts]);
  return ownWay;
}
