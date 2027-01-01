import { charsAtMost, FIELD_RULES, linesGone, MutationError, translationState, type Label, type SongPart, type TranslationRow } from '@gp/core';
import { useRef, useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { AutoSaveField, type AutoSaveControl } from '../../ui/AutoSave.tsx';
import { CARD } from '../../ui/List.tsx';
import { PILL } from '../songEditorLook.ts';
import { languageInText, languageName } from './languages.ts';

/** What is amber on the page: a part to look over, and what is wrong with a text. */
export const AMBER_BOX = 'rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-800 dark:text-amber-200';

/** The page's quiet texts: a step darker than the app's others, as they lie on the grey ground (axe's 4.5:1). */
export const QUIET = 'text-stone-600 dark:text-stone-400';

/** A button whose text goes on a second line rather than out of a narrow page with large text. */
export const WRAPPING = 'max-w-full whitespace-normal! h-auto! min-h-9 touch:min-h-11 py-1.5';

const MAX = FIELD_RULES.partContent.max;
/** The most characters a part takes, as a text says it. */
export const maxCharsText = () => MAX.toLocaleString(locale());

/** Why a translation was not saved, in words that say what to do. */
export const notSavedText = (e: unknown) => t(e instanceof MutationError && e.code === 'limit' ? 'translation.full' : 'translation.notSaved');

/** A part's name: its label, else its place in the song ("Del 2"), as its text is shown beside it. */
export const nameOf = (label: Label | undefined, index: number) => label?.text ?? t('translation.part', { n: index + 1 });

/** A part's name as its label's coloured pill, or in grey without one. */
export function PartLabel({ label, index }: { label: Label | undefined; index: number }) {
  return label ? (
    <span className={`${PILL} shrink-0`} style={{ background: label.color }}>
      {label.text}
    </span>
  ) : (
    <span className={`shrink-0 text-xs font-semibold ${QUIET}`}>{nameOf(label, index)}</span>
  );
}

/**
 * One part of a song's translation (SONG-R69): the original to read beside the field to write in, or over it where the
 * page is narrow. Where the original has changed since, what it said and "Översättningen stämmer": a change of the
 * text alone does not do, as it saves itself while it is typed (SONG-R61).
 */
export function TranslationPart({ part, index, label, lang, original, translation, onSaved }: { part: SongPart; index: number; label: Label | undefined; lang: string; original: string; translation: TranslationRow | undefined; onSaved: () => void }) {
  const db = useDb();
  const row = useRef<HTMLLIElement>(null);
  const field = useRef<AutoSaveControl>(null);
  /** The original as it stood here when the text not saved yet was begun: what it is a translation of, whatever it is now. */
  const saw = useRef<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stored = translation?.content ?? '';
  // Another text, this field's or from elsewhere: what was wrong was with the one before.
  const [shown, setShown] = useState(stored);
  if (stored !== shown) {
    setShown(stored);
    setProblem(null);
  }
  const state = part.content.trim() === '' ? 'ready' : translationState(part.content, translation);
  const before = translation && state === 'review' ? linesGone(translation.sourceText, part.content) : [];

  /** What is wrong with the text before it is sent: told of as it is typed or pasted, never cut short unseen. */
  const wrongWith = (text: string) => (charsAtMost(text, MAX) ? null : t('translation.tooLong', { max: maxCharsText() }));
  const typed = (text: string) => {
    saw.current ??= part.content;
    setProblem(wrongWith(text));
  };
  const save = async (content: string, replaces: string) => {
    const sourceText = saw.current ?? part.content;
    saw.current = null;
    const wrong = wrongWith(content);
    try {
      // Refused here, so the field keeps it.
      if (wrong) throw new MutationError('invalid-args', 'the translation is too long');
      await db.mutate('setPartTranslation', { partId: part.id, lang, content, sourceText, replaces });
    } catch (e) {
      saw.current ??= sourceText;
      setProblem(wrong ?? notSavedText(e));
      throw e;
    }
  };
  const confirm = async () => {
    const sourceText = part.content;
    const content = await field.current?.settle();
    if (!content?.trim()) return; // not stored, and the field says why
    try {
      await db.mutate('confirmPartTranslation', { partId: part.id, lang, content, sourceText });
    } catch (e) {
      console.error('save failed', e);
      return setProblem(notSavedText(e));
    }
    onSaved();
    row.current?.focus(); // the button pressed is gone
  };

  const name = nameOf(label, index);
  const column = `px-4 pt-2 text-xs ${QUIET} @md:hidden`;
  return (
    <li ref={row} tabIndex={-1} data-translation-of={part.id} className="space-y-1 outline-none">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 min-h-8">
        <PartLabel label={label} index={index} />
        {state === 'missing' && <span className={`text-xs ${QUIET}`}>{t('translation.missing')}</span>}
        {state === 'review' && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{t('translation.review')}</span>}
      </div>
      <div className={`${CARD} grid @md:grid-cols-2`}>
        <div className="min-w-0 bg-raised/50 dark:bg-raised/40">
          <div className={column}>{t('song.original')}</div>
          <p lang={original} dir="auto" className="px-4 py-3 @max-md:pt-0.5 text-row/6 whitespace-pre-wrap break-words text-stone-600 dark:text-stone-300">
            {part.content}
          </p>
        </div>
        <div
          onInput={(e) => typed((e.target as HTMLTextAreaElement).value)}
          className="min-w-0 border-separator @max-md:border-t-[0.5px] @md:border-l-[0.5px] focus-within:ring-2 focus-within:ring-inset focus-within:ring-sky-500 rounded-[inherit]"
        >
          <div className={column}>{languageName(lang)}</div>
          <AutoSaveField
            label={`${name}, ${languageInText(lang)}`}
            value={stored}
            multiline
            bare
            warnOnClash
            rows={part.content.split('\n').length}
            placeholder={t('translation.write')}
            inputClassName="@max-md:pt-0.5"
            lang={lang}
            dir="auto"
            control={field}
            onSave={save}
            onSaved={onSaved}
          />
        </div>
      </div>
      {problem && (
        <p role="alert" className={`mt-2 font-medium ${AMBER_BOX}`}>
          {problem}
        </p>
      )}
      {state === 'review' && (
        <div className={`mt-2 space-y-2 ${AMBER_BOX}`}>
          <p className="font-medium">{t('translation.changed')}</p>
          {before.length > 0 && (
            <p lang={original} dir="auto" className="whitespace-pre-line break-words text-stone-700 dark:text-stone-300">
              {t('translation.before', { text: before.join('\n') })}
            </p>
          )}
          <AppButton variant="secondary" className={WRAPPING} aria-label={`${t('translation.confirm')}: ${name}`} onClick={() => void confirm()}>
            {t('translation.confirm')}
          </AppButton>
        </div>
      )}
    </li>
  );
}
