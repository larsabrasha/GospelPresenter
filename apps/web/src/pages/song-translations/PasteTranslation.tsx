import { charsAtMost, FIELD_RULES, pasteChanges, pastedParagraphs, type Label, type SongPart } from '@gp/core';
import { useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { songPage } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Dialog, DialogButtons } from '../../ui/Dialog.tsx';
import { FloatingTextarea } from '../../ui/Floating.tsx';
import { languageInText, listed } from './languages.ts';
import { pasteFitText } from './pasteFit.ts';
import { AMBER_BOX, maxCharsText, notSavedText, PartLabel, QUIET } from './TranslationPart.tsx';

/** A text's first line, to know it by. */
const firstLine = (text: string) => text.split('\n').find((l) => l.trim() !== '') ?? '';

/**
 * Klistra in hela texten (issue 68, SONG-R70): a whole song's text divided at its blank lines, a paragraph for each of the
 * song's parts with text, from the top. How it is divided shows beside it as it is written, with what is left over. The
 * parts that get no paragraph keep the text they have; what is replaced is in the song's history (SONG-R63).
 */
export function PasteTranslation({
  songId,
  lang,
  original,
  parts: atFirst,
  translated,
  text,
  onText,
  onClose,
  onSaved,
}: {
  songId: string;
  lang: string;
  original: string;
  /** The song's parts with text, as they are when the dialog opens. */
  parts: { part: SongPart; name: string; label: Label | undefined }[];
  /** The ids of the parts that have a translation already. */
  translated: ReadonlySet<string>;
  text: string;
  onText: (text: string) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const db = useDb();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Those the text was divided for, whatever happens to the song meanwhile: a part removed by someone else would otherwise
  // move the paragraphs after it to other parts, unseen.
  const [parts, setParts] = useState(atFirst);
  const paragraphs = pastedParagraphs(text);
  const filled = parts.slice(0, paragraphs.length).map(({ part, name }, i) => ({ part, name, content: paragraphs[i]! }));
  const tooLong = filled.findIndex((f) => !charsAtMost(f.content, FIELD_RULES.partContent.max));
  const fit = pasteFitText(
    paragraphs.length,
    parts.map(({ name }) => name),
  );
  const wrong = tooLong >= 0 ? t('translation.longParagraph', { n: tooLong + 1, max: maxCharsText() }) : problem;

  const use = async () => {
    setSaving(true);
    try {
      const here = new Set((await songPage(db, songId)).parts.map((p) => p.id));
      const gone = filled.filter((f) => !here.has(f.part.id));
      if (gone.length) {
        // Nothing is written: the text stays, divided anew for the parts there are.
        setParts(parts.filter((p) => here.has(p.part.id)));
        setProblem(t('translation.gone', { parts: listed(gone.map((f) => f.name)) }));
        return setSaving(false);
      }
      const { paste, each } = pasteChanges(songId, lang, filled.map(({ part, content }) => ({ partId: part.id, content, sourceText: part.content })));
      await db.mutate('pasteTranslation', paste);
      await Promise.all(each.map((one) => db.mutate('setPartTranslation', one)));
    } catch (e) {
      console.error('save failed', e);
      setProblem(notSavedText(e));
      return setSaving(false);
    }
    onText('');
    onSaved();
    onClose();
  };

  return (
    <Dialog title={t('translation.paste')} onClose={onClose} maxWidthClass="max-w-3xl" showClose>
      <p className="text-sm text-stone-600 dark:text-stone-300">{t('translation.pasteHint', { language: languageInText(lang) })}</p>
      <div className="grid gap-4 sm:grid-cols-2 items-start">
        <FloatingTextarea
          label=""
          aria-label={t('translation.wholeText')}
          bare
          rows={8}
          lang={lang}
          dir="auto"
          value={text}
          onChange={(e) => {
            onText(e.target.value);
            setProblem(null);
          }}
          className="min-w-0 overflow-hidden rounded-xl border border-stone-200 dark:border-stone-600 focus-within:ring-2 focus-within:ring-sky-500"
          // A whole song is long: it scrolls in its box, and the buttons stay near.
          inputClassName="max-h-[50dvh] overflow-y-auto!"
        />
        <div className="min-w-0 space-y-2">
          <h3 className="px-1 text-sm/5 font-semibold text-stone-600 dark:text-stone-400">{t('translation.divided')}</h3>
          <ol className="rounded-xl border-[0.5px] border-separator divide-y-[0.5px] divide-separator">
            {parts.map(({ part, name, label }, i) => (
              <li key={part.id} data-testid="pasted-part" className="px-3 py-2.5 space-y-1">
                <div className="flex items-center gap-2 min-w-0">
                  <PartLabel label={label} name={name} />
                  <span lang={original} className={`min-w-0 truncate text-xs ${QUIET}`}>
                    {firstLine(part.content)}
                  </span>
                </div>
                <p lang={lang} dir="auto" className="min-h-5 truncate text-sm">
                  {firstLine(paragraphs[i] ?? '')}
                </p>
              </li>
            ))}
          </ol>
          {fit && (
            <p role="status" className={AMBER_BOX}>
              {fit}
            </p>
          )}
          {wrong && (
            <p role="alert" className={`font-medium ${AMBER_BOX}`}>
              {wrong}
            </p>
          )}
        </div>
      </div>
      <DialogButtons>
        <AppButton variant="cancel" onClick={onClose}>
          {t('common.cancel')}
        </AppButton>
        <AppButton disabled={!filled.length || tooLong >= 0} loading={saving} onClick={() => void use()}>
          {t(filled.some((f) => translated.has(f.part.id)) ? 'translation.replace' : 'translation.use')}
        </AppButton>
      </DialogButtons>
    </Dialog>
  );
}
