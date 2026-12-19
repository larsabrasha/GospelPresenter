// The line under the demo's Bible picker (docs/demo.md): its Bibles have seven books, and Svenska 1917 names its
// source, Språkbanken, as its licence, CC BY 4.0, asks.
import { bibleId } from '@gp/core';
import { t } from '../i18n.ts';

export function DemoBibleNote({ bible }: { bible: string }) {
  return (
    <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
      {t('demo.bibleBooks')}
      {bible === bibleId('SV1917') && ` ${t('demo.bibleCredit')}`}
    </p>
  );
}
