import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { language, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { PageDialog } from '../../ui/Dialog.tsx';
import { WarningIcon } from '../../ui/icons.tsx';
import { usePrint } from '../../ui/print.tsx';
import { ToggleRow } from '../../ui/Toggle.tsx';
import { TextSegmented } from '../../ui/ViewPicker.tsx';
import { localToday, shortDate } from '../dashboard.ts';
import { PAPERS, usePrintChoices, type Paper, type PrintChoices, type PrintKind, type PrintSource } from './printData.ts';
import { programmeBlocks } from './Programme.tsx';
import { NORMAL, runSheetBlocks, TIGHT, type Block } from './RunSheet.tsx';
import { pagesOf, Sheet, useMeasured, type Variant } from './Sheets.tsx';
import { fewest } from './paginate.ts';

const PAPER_NAMES: { key: Paper; label: string }[] = [
  { key: 'a5', label: 'A5' },
  { key: 'a4', label: 'A4' },
  { key: 'letter', label: 'Letter' },
];
const PAPER_SIZES: Record<Paper, string> = { a5: '148 × 210 mm', a4: '210 × 297 mm', letter: '216 × 279 mm' };
const PAPER_HINTS = { a5: 'print.a5Hint', a4: 'print.a4Hint', letter: 'print.letterHint' } as const;

/** The ways to lay the choices out, the first the one to print unless a later one saves a page (docs/printing.md, "Pages"). */
function variantsOf(src: PrintSource, c: PrintChoices): Variant[] {
  const margin = PAPERS[c.paper].margin;
  if (c.kind === 'programme') return [{ blocks: programmeBlocks(src, c.texts), margin }];
  const tight = Math.max(24, margin - 8);
  const sheets = (comments: boolean) => [
    { blocks: runSheetBlocks(src, comments, NORMAL), margin },
    { blocks: runSheetBlocks(src, comments, TIGHT), margin: tight },
  ];
  // Without comments too, to say whether turning them off would bring it onto one page.
  return [...sheets(c.comments), ...(c.comments ? sheets(false) : [])];
}

/** The first two layouts' pages, the one to print and the index of its variant. */
function best(laid: Block[][][]): { pages: Block[][]; index: number } {
  const chosen = fewest(laid[0] ?? [], laid[1]);
  return { pages: chosen.pages, index: chosen.tight ? 1 : 0 };
}

/** "Utskriven fre 11 december 16:40", the time Skriv ut was chosen, on a körschema's foot. */
function printedAt(now: Date): string {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return t('print.printed', { when: `${shortDate(localToday(now), false)} ${time}` });
}

/** The pages as the printer gets them: the paper's size, no margin of the browser's own (the pages have theirs). */
function Printout({ paper, margin, pages, printed }: { paper: Paper; margin: number; pages: Block[][]; printed: string }) {
  return (
    <>
      <style>{`@page { size: ${PAPERS[paper].css}; margin: 0; }`}</style>
      {pages.map((blocks, i) => (
        <Sheet key={i} paper={paper} margin={margin} blocks={blocks} number={pages.length > 1 ? String(i + 1) : ''} printed={printed} />
      ))}
    </>
  );
}

/** A kind of printout as a card of the dialog's side: its name and whom it is for. */
function KindCard({ on, title, hint, onClick }: { on: boolean; title: string; hint: string; onClick: () => void }) {
  return (
    <AppButton
      variant="plain"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`w-full text-left rounded-xl px-3.5 py-3 cursor-pointer transition-colors ${on ? 'bg-sky-50 dark:bg-sky-900/30 ring-2 ring-sky-500' : 'bg-raised/60 ring-1 ring-separator hover:bg-raised'}`}
    >
      <span className="block text-sm font-semibold">{title}</span>
      <span className="block mt-0.5 text-[13px]/[1.4] text-stone-500 dark:text-stone-400">{hint}</span>
    </AppButton>
  );
}

/** The width of an element as it changes, to scale the preview's pages to the room they have. */
function useWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, width];
}

/**
 * Skriv ut (docs/printing.md; Lars, 2026-12-11, from the mockup): what to print, a körschema or a programblad, the
 * paper, and one switch for the kind; everything else follows from the kind. The preview is the pages as they print,
 * shared out from their measured heights; Skriv ut opens the system's print dialog, where Spara som PDF is.
 */
export function PrintDialog({ source, onClose }: { source: PrintSource; onClose: () => void }) {
  const [choices, choose] = usePrintChoices();
  const { kind, paper } = choices;
  const runSheet = kind === 'runSheet';
  const variants = useMemo(() => variantsOf(source, choices), [source, choices]);
  const signature = useMemo(() => JSON.stringify([choices, language(), source]), [choices, source]);
  const { measure, heights } = useMeasured(variants, paper, signature);
  const laid = heights ? variants.map((v, i) => pagesOf(v, heights[i] ?? [], paper)) : null;
  const chosen = laid ? best(laid) : null;
  const without = laid && runSheet && choices.comments ? best(laid.slice(2)).pages.length : null;
  const [now, setNow] = useState(() => new Date());
  const { print, printing } = usePrint();
  const [previewBox, previewWidth] = useWidth();
  const zoom = previewWidth ? Math.min(1, previewWidth / PAPERS[paper].width) : 1;
  const margin = chosen ? variants[chosen.index]!.margin : 0;
  const pages = chosen?.pages ?? [];
  const printed = runSheet ? printedAt(now) : '';

  const printNow = () => {
    const at = new Date();
    setNow(at);
    print(<Printout paper={paper} margin={margin} pages={pages} printed={runSheet ? printedAt(at) : ''} />);
  };
  const kinds: { key: PrintKind; label: string }[] = [
    { key: 'runSheet', label: t('print.runSheet') },
    { key: 'programme', label: t('print.programme') },
  ];
  const switchRow = runSheet ? (
    <ToggleRow label={t('print.comments')} sub={<span className="max-sm:hidden">{t('print.commentsHint')}</span>} checked={choices.comments} onChange={(on) => choose({ comments: on })} />
  ) : (
    <ToggleRow label={t('print.texts')} sub={<span className="max-sm:hidden">{t('print.textsHint')}</span>} checked={choices.texts} onChange={(on) => choose({ texts: on })} />
  );
  let warning: ReactNode = null;
  if (runSheet && pages.length > 1)
    warning = (
      <div role="status" className="flex gap-2.5 rounded-xl p-3 text-[13px]/[1.45] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
        <WarningIcon className="size-5 shrink-0" />
        <div className="min-w-0 space-y-2">
          <p>
            {t('print.long', { n: String(pages.length) })} {without === 1 ? t('print.fitsWithout') : paper === 'a5' ? t('print.a4Room') : ''}
          </p>
          {without === 1 && (
            <AppButton variant="neutral" className="text-[13px]!" onClick={() => choose({ comments: false })}>
              {t('print.commentsOff')}
            </AppButton>
          )}
        </div>
      </div>
    );

  return (
    <PageDialog title={t('print.title')} onClose={onClose}>
      <div className="flex-1 min-h-0 grid grid-rows-[auto_minmax(0,1fr)_auto] sm:grid-rows-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_22.5rem]">
        <aside className="sm:col-start-2 sm:row-start-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 sm:space-y-5 sm:border-l-[0.5px] sm:border-separator">
          <TextSegmented className="w-fit sm:hidden" label={t('print.kindLabel')} options={kinds} value={kind} onChange={(k) => choose({ kind: k })} />
          <div className="max-sm:hidden space-y-2.5">
            <h3 className="text-sm font-semibold">{t('print.kindLabel')}</h3>
            <div role="radiogroup" aria-label={t('print.kindLabel')} className="space-y-2.5">
              <KindCard on={runSheet} title={t('print.runSheet')} hint={t('print.runSheetHint')} onClick={() => choose({ kind: 'runSheet' })} />
              <KindCard on={!runSheet} title={t('print.programme')} hint={t('print.programmeHint')} onClick={() => choose({ kind: 'programme' })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <h3 className="max-sm:hidden text-sm font-semibold">{t('print.paper')}</h3>
            <TextSegmented className="w-fit" label={t('print.paper')} options={PAPER_NAMES} value={paper} onChange={(p) => choose({ paper: p })} />
            <p className="max-sm:hidden text-[13px]/[1.4] text-stone-500 dark:text-stone-400">{t(PAPER_HINTS[paper])}</p>
          </div>
          {switchRow}
          {warning}
          <p className="max-sm:hidden text-xs text-stone-400 dark:text-stone-500">{t('print.kept')}</p>
        </aside>
        <div ref={previewBox} className="sm:col-start-1 sm:row-start-1 sm:row-span-2 min-h-0 overflow-auto bg-stone-200 dark:bg-stone-900 p-4 sm:p-8">
          <p className="mb-3 text-center text-xs text-stone-500 dark:text-stone-400 tabular-nums" data-testid="print-pages">
            {[PAPER_NAMES.find((p) => p.key === paper)?.label, PAPER_SIZES[paper], t(pages.length === 1 ? 'print.onePage' : 'print.pages', { n: String(pages.length) })].join(' · ')}
          </p>
          <div className="flex flex-col items-center gap-6" style={{ zoom }} data-testid="print-preview">
            {pages.map((blocks, i) => (
              <Sheet key={i} paper={paper} margin={margin} blocks={blocks} number={pages.length > 1 ? String(i + 1) : ''} printed={printed} />
            ))}
          </div>
        </div>
        <div className="sm:col-start-2 sm:row-start-2 p-4 sm:px-5 sm:pb-5 sm:pt-0 sm:border-l-[0.5px] sm:border-separator">
          <AppButton className="w-full" disabled={!chosen} onClick={printNow}>
            {t('print.title')}
          </AppButton>
        </div>
      </div>
      {createPortal(measure, document.body)}
      {printing}
    </PageDialog>
  );
}
