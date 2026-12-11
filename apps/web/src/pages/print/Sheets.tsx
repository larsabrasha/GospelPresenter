import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { paginate } from './paginate.ts';
import { PAPERS, type Paper } from './printData.ts';
import type { Block } from './RunSheet.tsx';

/** One way to lay a printout out: its blocks and the margin round them. */
export interface Variant {
  blocks: Block[];
  margin: number;
}

/** A page's height to fill, a pixel short of the paper's so rounding never spills a blank page out of the printer. */
const pageHeight =(paper: Paper) => Math.floor(PAPERS[paper].height) - 1;

/**
 * The variants' blocks drawn out of sight at the width they have on the page, and measured (docs/printing.md, "Pages"):
 * the pages are shared out from what the browser draws, not from a guess. `heights` is null until they are measured
 * for this `signature`, which says what they hold.
 */
export function useMeasured(variants: Variant[], paper: Paper, signature: string): { measure: ReactNode; heights: number[][] | null } {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ signature: string; heights: number[][] } | null>(null);
  useLayoutEffect(() => {
    const groups = [...(box.current?.children ?? [])];
    setMeasured({ signature, heights: groups.map((g) => [...g.children].map((b) => b.getBoundingClientRect().height)) });
  }, [signature]);
  const width = PAPERS[paper].width;
  const measure = (
    <div ref={box} aria-hidden="true" inert className="fixed left-0 top-0 -translate-x-[200%] invisible pointer-events-none">
      {variants.map((v, i) => (
        <div key={i} style={{ width: width - 2 * v.margin }}>
          {v.blocks.map((b) => (
            <div key={b.key} className="flow-root">
              {b.node}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
  return { measure, heights: measured?.signature === signature ? measured.heights : null };
}

/** A variant's blocks on pages, from their measured heights. */
export function pagesOf(variant: Variant, heights: number[], paper: Paper): Block[][] {
  const room = pageHeight(paper) - 2 * variant.margin;
  return paginate(
    variant.blocks.map((b, i) => ({ height: heights[i] ?? 0, keep: b.keep, point: b.point })),
    room,
  ).map((page) => page.map((i) => variant.blocks[i]!));
}

/**
 * A page of the printout, white whatever the theme: its blocks, and at its foot the page's number when there are more
 * and, on a körschema, when it was printed. On the screen a sheet with a shadow; on paper the page itself.
 */
export function Sheet({ paper, margin, blocks, number, printed }: { paper: Paper; margin: number; blocks: Block[]; number: string; printed: string }) {
  return (
    <section
      className="print-exact relative shrink-0 bg-white text-stone-900 overflow-hidden break-after-page last:break-after-auto shadow-[0_1px_3px_rgba(28,25,23,0.14),0_0_0_1px_rgba(28,25,23,0.06)] print:shadow-none"
      style={{ width: PAPERS[paper].width, height: pageHeight(paper), padding: margin }}
    >
      {blocks.map((b) => (
        <div key={b.key} className="flow-root">
          {b.node}
        </div>
      ))}
      <footer className="absolute grid grid-cols-[1fr_auto_1fr] gap-3 text-[11px]/4 text-stone-500" style={{ left: margin, right: margin, bottom: (margin - 16) / 2 }}>
        <span />
        <span className="text-xs/4">{number}</span>
        <span className="text-right">{printed}</span>
      </footer>
    </section>
  );
}
