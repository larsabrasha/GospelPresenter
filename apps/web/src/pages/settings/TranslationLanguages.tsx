import { LANGUAGES, MutationError, TRANSLATION_LANGUAGES_MAX } from '@gp/core';
import { useEffect, useRef, useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { songTranslations } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useSaveFailed, useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { handFocus } from '../../ui/focusFrom.ts';
import { ACTION_ROW, Group, GROUP_ROW, PopUp } from '../../ui/Group.tsx';
import { CheckIcon } from '../../ui/icons.tsx';
import { MoreMenu } from '../../ui/MoreMenu.tsx';
import { SearchField, useFocusWhenShown } from '../../ui/Picker.tsx';
import { GROUP, Sheet, SHEET_ROW, useSheetDismiss } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { findLanguages, languageInText, languageName, languagesByName } from '../song-translations/languages.ts';
import { QUIET } from '../song-translations/TranslationPart.tsx';

/**
 * Översättningar under Organisationens inställningar (issue 68, SONG-R71), for an Admin: the language the songs are
 * written in, and those they are translated to, added and removed one at a time. With none chosen nothing of it is seen
 * elsewhere. One removed keeps its translations, as the question before it says.
 */
export function TranslationLanguages() {
  const db = useDb();
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  const [adding, setAdding] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  const chosen = useDataReading((d) => songTranslations(d, []), [], ['org_settings']);
  // The focus was on a removed row's ⋯ and is gone with it: to Lägg till språk, once both the question and the row are.
  const removed = useRef<string | null>(null);
  useEffect(() => {
    if (!removed.current || dialog || chosen?.languages.includes(removed.current)) return;
    removed.current = null;
    handFocus(add.current);
  }, [dialog, chosen]);
  if (!chosen) return null;
  const remove = (lang: string) =>
    ask({
      title: t('translation.removeLanguage'),
      text: t('translation.removeLanguageText', { language: languageInText(lang) }),
      confirm: t('common.remove'),
      busy: t('common.removing'),
      run: async () => {
        if (await trySave(db.mutate('removeTranslationLanguage', { lang }))) removed.current = lang;
      },
    });
  return (
    <>
      <Group title={t('translation.title')} footer={t('translation.languagesHint')}>
        <label className={GROUP_ROW}>
          <span>{t('translation.songLanguage')}</span>
          <PopUp value={chosen.original} onChange={(e) => void trySave(db.mutate('setSongLanguage', { lang: e.target.value }))}>
            {languagesByName().map(({ code }) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </PopUp>
        </label>
        {chosen.languages.map((lang) => (
          <div key={lang} className={`${GROUP_ROW} pr-2`} data-testid="translation-language">
            <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2">
              <LanguageNames code={lang} />
            </span>
            <MoreMenu name={languageName(lang)} choices={[{ label: t('translation.removeLanguage'), danger: true, onChoose: () => void remove(lang) }]} />
          </div>
        ))}
        <AppButton ref={add} variant="plain" className={ACTION_ROW} onClick={() => setAdding(true)}>
          {t('translation.addLanguage')}
        </AppButton>
      </Group>
      {adding && <AddLanguage original={chosen.original} taken={chosen.languages} onClose={() => setAdding(false)} />}
      {dialog}
    </>
  );
}

/** A language's name in the page's language, and in its own in grey where that is another word. */
function LanguageNames({ code }: { code: string }) {
  const own = LANGUAGES.find((l) => l.code === code)?.own;
  return (
    <>
      <span>{languageName(code)}</span>
      {own && own !== languageName(code) && (
        <span lang={code} dir="auto" className={`${QUIET} group-disabled:text-inherit`}>
          {own}
        </span>
      )}
    </>
  );
}

/** Lägg till språk: every language but the songs' own, by name, those there already with a tick; a search over them. */
function AddLanguage({ original, taken, onClose }: { original: string; taken: string[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useFocusWhenShown(search, true);
  const found = findLanguages(query).filter((l) => l.code !== original);
  return (
    <Sheet title={t('translation.addLanguage')} onClose={onClose}>
      <div
        onKeyDown={(e) => {
          // One step at a time: Escape empties the search first, and closes the sheet once it is empty.
          if (e.key !== 'Escape' || !query) return;
          e.preventDefault();
          e.stopPropagation();
          setQuery('');
        }}
      >
        <SearchField compact filled inputRef={search} value={query} onChange={setQuery} label={t('translation.searchLanguage')} />
      </div>
      {/* As high whatever the search finds, so the field stays where it is under the finger. */}
      <div className="h-[55svh] overflow-y-auto [scrollbar-gutter:auto] rounded-[1.375rem]">
        {found.length ? (
          <ul className={GROUP} aria-label={t('translation.addLanguage')}>
            {found.map(({ code }) => (
              <li key={code}>
                <LanguageChoice code={code} taken={taken.includes(code)} />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="px-4 py-3 text-stone-500 dark:text-stone-400">
            {t('translation.noLanguage', { query: query.trim() })}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** A language to add: a press adds it and closes the sheet. */
function LanguageChoice({ code, taken }: { code: string; taken: boolean }) {
  const db = useDb();
  const toast = useToast();
  const saveFailed = useSaveFailed();
  const dismiss = useSheetDismiss();
  const add = () =>
    dismiss(() => {
      db.mutate('addTranslationLanguage', { lang: code }).catch((e: unknown) => {
        if (e instanceof MutationError && e.code === 'limit') return toast(t('translation.languagesFull', { max: TRANSLATION_LANGUAGES_MAX }), 'warning');
        console.error('save failed', e);
        saveFailed();
      });
    });
  return (
    <AppButton
      variant="plain"
      aria-pressed={taken}
      disabled={taken}
      onClick={add}
      className={`group w-full ${SHEET_ROW} px-4 py-2 flex items-center gap-3 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06] disabled:text-stone-500 dark:disabled:text-stone-400 disabled:cursor-default disabled:hover:bg-transparent`}
    >
      <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-3">
        <LanguageNames code={code} />
      </span>
      {taken && <CheckIcon className="size-4 shrink-0 text-sky-500" />}
    </AppButton>
  );
}
