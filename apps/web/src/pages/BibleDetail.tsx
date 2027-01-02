import { BIBLE_LIMITS, FIELD_RULES, NO_ABBREVIATION } from '@gp/core';
import { useState } from 'react';
import { useData, useDb, useDbStatus } from '../db/react.tsx';
import { listBibles, type InstalledBible } from '../db/queries.ts';
import { t } from '../i18n.ts';
import { loadingText } from '../ui/playful.ts';
import { isHostWindow } from '../hostWindow.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { AutoSaveField, useSavedIndicator, useTrySave } from '../ui/AutoSave.tsx';
import { useConfirm } from '../ui/Dialog.tsx';
import { DANGER_ROW, GROUP_ROW, Group, PopUp, SwitchRow } from '../ui/Group.tsx';
import { CheckIcon } from '../ui/icons.tsx';
import { DetailHeader, PageContainer } from '../ui/PageContainer.tsx';
import { href, navigate } from '../ui/router.ts';
import { useToast } from '../ui/Toast.tsx';
import { formatBytes } from '../ui/formatBytes.ts';
import { languageName, languagesByName } from './song-translations/languages.ts';

/** Whether this device keeps a translation's text, in a word: for the list's row and the switch's line. */
export function offlineLine(b: InstalledBible, host: boolean): string | null {
  if (host || (b.kept && b.stored)) return t('bibles.offline');
  if (b.kept) return t('bibles.fetching');
  return null;
}

/** A translation's abbreviation, null for one whose file had none until an Admin writes one. */
export const abbreviationOf = (b: InstalledBible): string | null => (b.abbreviation === NO_ABBREVIATION ? null : b.abbreviation);

/**
 * A translation, as iOS's Settings has a row's page (Lars, 2026-11-04): its name and its abbreviation, saved as they are
 * typed; its language, which a guest's Bible must have (BIBLE-R18); how long it is;
 * whether this device keeps it offline, as a switch (a desktop host keeps every one and shows no switch); and Ta bort
 * bibel, red in a group of its own, asked first.
 */
export function BibleDetail({ id }: { id: string }) {
  const db = useDb();
  const toast = useToast();
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  const saved = useSavedIndicator();
  const bibles = useData(listBibles, []);
  const status = useDbStatus();
  const host = isHostWindow();
  /** A device that keeps nothing between reloads cannot keep a text offline. */
  const persistent = status?.storage === 'opfs';
  const [keeping, setKeeping] = useState(false);
  const bible = bibles?.find((b) => b.id === id);
  if (!bible)
    return (
      <PageContainer>
        <DetailHeader backHref={href({ page: 'bibles' })} title="" className="px-5" />
        <p className={`px-7 ${bibles ? 'text-stone-500 dark:text-stone-400' : 'loading-line text-stone-400'}`}>{bibles ? t('bibles.notFound') : loadingText()}</p>
      </PageContainer>
    );

  // How much its text takes on this device, as Lagring tells a presentation's (Lars, 2026-12-13).
  const size = bible.stored && bible.storedBytes > 0 ? formatBytes(bible.storedBytes) : undefined;
  const keep = async (on: boolean) => {
    if (keeping) return;
    setKeeping(true);
    try {
      const ok = await db.keepBible(bible.id, on);
      toast(t(!on ? 'bibles.offlineRemoved' : ok ? 'bibles.offlineDownloaded' : 'bibles.offlineFailed'));
    } finally {
      setKeeping(false);
    }
  };
  const remove = async () => {
    if (await ask({ title: t('bibles.delete'), text: t('bibles.deleteConfirm', { name: bible.name }), bold: bible.name, confirm: t('bibles.delete'), run: () => db.mutate('deleteBible', { id: bible.id }) })) {
      toast(t('bibles.deleted'));
      navigate({ page: 'bibles' });
    }
  };

  return (
    <PageContainer>
      {dialog}
      <DetailHeader backHref={href({ page: 'bibles' })} title={bible.name} saved={saved.node} className="px-5" />
      <Group footer={bible.lang ? undefined : t('bibles.languageHint')}>
        <AutoSaveField bare label={t('song.name')} maxChars={FIELD_RULES.name.max} value={bible.name} onSave={(v) => (v.trim() ? db.mutate('renameBible', { id: bible.id, name: v }) : undefined)} onSaved={saved.show} />
        <AutoSaveField
          bare
          label={t('bibles.abbreviation')}
          maxChars={BIBLE_LIMITS.abbreviation}
          value={abbreviationOf(bible) ?? ''}
          onSave={(v) => (v.trim() ? db.mutate('setBibleAbbreviation', { id: bible.id, abbreviation: v }) : undefined)}
          onSaved={saved.show}
        />
        <label className={GROUP_ROW}>
          <span>{t('bibles.language')}</span>
          <PopUp value={bible.lang ?? ''} onChange={(e) => void trySave(db.mutate('setBibleLanguage', { id: bible.id, language: e.target.value || null }))}>
            <option value="">{t('bibles.languageNotSet')}</option>
            {languagesByName().map(({ code }) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </PopUp>
        </label>
        <p className={GROUP_ROW}>
          <span>{t('bibles.verses')}</span>
          <span className="text-stone-500 dark:text-stone-400 tabular-nums">{bible.verseCount.toLocaleString()}</span>
        </p>
      </Group>
      {host ? (
        <Group>
          <p className={GROUP_ROW}>
            <span>{t('bibles.offline')}</span>
            <span className="flex items-center gap-2 text-stone-500 dark:text-stone-400 tabular-nums">
              {size}
              <CheckIcon className="size-4 text-sky-500" />
            </span>
          </p>
        </Group>
      ) : (
        <Group footer={!status || persistent ? undefined : t('bibles.offlineUnavailable')}>
          <SwitchRow
            title={t('bibles.offline')}
            description={bible.kept && !bible.stored ? t('bibles.fetching') : size ? t('bibles.storedSize', { size }) : undefined}
            checked={bible.kept}
            disabled={!persistent || keeping}
            onChange={(on) => void keep(on)}
          />
        </Group>
      )}
      <Group>
        <AppButton variant="plain" className={DANGER_ROW} onClick={() => void remove()}>
          {t('bibles.delete')}
        </AppButton>
      </Group>
    </PageContainer>
  );
}
