import { t } from '../../i18n.ts';
import { listed } from './languages.ts';

/**
 * What to say where a pasted text has another number of paragraphs than the song has parts with text (SONG-R70): how many
 * of each, and which paragraphs are left out or which parts are not changed. Null where they are as many.
 */
export function pasteFitText(paragraphs: number, parts: string[]): string | null {
  if (!paragraphs || paragraphs === parts.length) return null;
  const counts = t('translation.counts', {
    paragraphs: t(paragraphs === 1 ? 'translation.paragraphs.one' : 'translation.paragraphs.many', { n: paragraphs }),
    parts: t(parts.length === 1 ? 'translation.parts.one' : 'translation.parts.many', { n: parts.length }),
  });
  if (paragraphs > parts.length) {
    const left = Array.from({ length: paragraphs - parts.length }, (_, i) => String(parts.length + i + 1));
    return `${counts} ${t(left.length === 1 ? 'translation.leftOut.one' : 'translation.leftOut.many', { paragraphs: listed(left) })}`;
  }
  const left = parts.slice(paragraphs);
  return `${counts} ${t(left.length === 1 ? 'translation.unchanged.one' : 'translation.unchanged.many', { parts: listed(left) })}`;
}
