import { translationProgress, type SongPart, type TranslationProgress, type TranslationRow } from '@gp/core';
import { t } from '../../i18n.ts';
import { Group, OpeningRow } from '../../ui/Group.tsx';
import { href } from '../../ui/router.ts';
import { languageName } from './languages.ts';

/** How far the song is translated, in the words of its row. */
function progressText({ state, done, of }: TranslationProgress): string {
  if (state === 'review') return t('translation.review');
  if (state === 'none') return t('translation.none');
  return state === 'ready' ? t('translation.ready') : t('translation.some', { n: done, m: of });
}

/**
 * Översättningar on a song's page (issue 68, SONG-R69): a row for each language the organisation translates to, with how
 * far the song is, that pushes its page in.
 */
export function TranslationRows({ songId, parts, languages, translations }: { songId: string; parts: SongPart[]; languages: string[]; translations: TranslationRow[] }) {
  return (
    <Group title={t('translation.title')}>
      {languages.map((lang) => (
        <OpeningRow
          key={lang}
          testId="translation-row"
          label={languageName(lang)}
          value={progressText(translationProgress(parts, translations, lang))}
          href={href({ page: 'songTranslation', id: songId, lang })}
        />
      ))}
    </Group>
  );
}
