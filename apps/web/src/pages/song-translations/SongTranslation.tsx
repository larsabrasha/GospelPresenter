import { useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { songPage, SONG_PAGE_READS, songTranslations, SONG_TRANSLATIONS_READS } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useSavedIndicator } from '../../ui/AutoSave.tsx';
import { DetailHeader, PageContainer } from '../../ui/PageContainer.tsx';
import { loadingText } from '../../ui/playful.ts';
import { href } from '../../ui/router.ts';
import { useGoneSong, useGoneTo } from '../songPage.ts';
import { languageName } from './languages.ts';
import { partNames } from './partNames.ts';
import { PasteTranslation } from './PasteTranslation.tsx';
import { QUIET, TranslationPart, WRAPPING } from './TranslationPart.tsx';

/**
 * A song's translation to one language (issue 68, SONG-R69; `/admin/songs/{id}/translations/{lang}`), pushed in from the
 * song's page as Historik is: Klistra in hela texten, then each part with its original beside the field, which saves
 * itself. A language taken out of the organisation's goes back to the song; what was written in it is kept (SONG-R64).
 */
export function SongTranslation({ id, lang }: { id: string; lang: string }) {
  const saved = useSavedIndicator();
  const page = useDataReading((d) => songPage(d, id), [id], SONG_PAGE_READS);
  const data = useDataReading((d) => songTranslations(d, [id]), [id], SONG_TRANSLATIONS_READS);
  const [pasting, setPasting] = useState(false);
  // Kept here, so closing the dialog by mistake does not lose the text.
  const [pasted, setPasted] = useState('');
  const missing = useGoneSong(!!page, page?.song);
  const noLanguage = !!data && !data.languages.includes(lang);
  useGoneTo(!missing && noLanguage, { page: 'song', id });

  const header = <DetailHeader backHref={href({ page: 'song', id })} title={languageName(lang)} saved={saved.node} className="px-5" />;
  if (!page || !data || missing || noLanguage)
    return (
      <PageContainer className="pb-8">
        {header}
        <div className="loading-line px-7 text-stone-400">{loadingText()}</div>
      </PageContainer>
    );
  const own = new Map(data.translations.filter((x) => x.lang === lang).map((x) => [x.partId, x]));
  const labels = page.parts.map((part) => (part.labelId ? page.labels.get(part.labelId) : undefined));
  const names = partNames(labels.map((l) => l?.text));
  // One without text has nothing to translate, but what was written for it still shows.
  const parts = page.parts.map((part, i) => ({ part, name: names[i]!, label: labels[i] })).filter(({ part }) => part.content.trim() !== '' || own.has(part.id));
  const withText = parts.filter(({ part }) => part.content.trim() !== '');
  return (
    <PageContainer className="pb-8">
      {header}
      <div className="@container space-y-4">
        {withText.length > 0 && (
          <AppButton variant="secondary" className={WRAPPING} onClick={() => setPasting(true)}>
            {t('translation.paste')}
          </AppButton>
        )}
        {parts.length ? (
          <>
            <div className={`hidden @md:grid grid-cols-2 pt-1 text-sm/5 font-semibold ${QUIET}`} aria-hidden="true">
              <span className="px-4">{t('song.original')}</span>
              <span className="px-4">{languageName(lang)}</span>
            </div>
            <ol className="space-y-4">
              {parts.map(({ part, name, label }) => (
                <TranslationPart key={part.id} part={part} name={name} label={label} lang={lang} original={data.original} translation={own.get(part.id)} onSaved={saved.show} />
              ))}
            </ol>
            <p className={`px-4 text-secondary ${QUIET}`}>{t('translation.foot')}</p>
          </>
        ) : (
          <p className={`px-4 ${QUIET}`}>{t('translation.noText')}</p>
        )}
      </div>
      {pasting && (
        <PasteTranslation
          songId={id}
          lang={lang}
          original={data.original}
          parts={withText}
          translated={new Set(own.keys())}
          text={pasted}
          onText={setPasted}
          onClose={() => setPasting(false)}
          onSaved={saved.show}
        />
      )}
    </PageContainer>
  );
}
