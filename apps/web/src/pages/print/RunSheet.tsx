import type { ReactNode } from 'react';
import { CommentIcon, ItemGlyph, SquaresOverlapIcon } from '../../ui/icons.tsx';
import { shortDate } from '../dashboard.ts';
import type { PrintSource } from './printData.ts';

/** A piece of a printout, measured whole and never cut over two pages (paginate.ts). */
export interface Block {
  key: string;
  node: ReactNode;
  keep?: boolean;
  point?: boolean;
}

/** A körschema's spacing: its own, or the tighter one it tries before it takes another page. */
export interface Spacing {
  /** Above and below each point. */
  row: number;
  /** Under the header and the participants. */
  gap: number;
}
export const NORMAL: Spacing = { row: 5, gap: 16 };
export const TIGHT: Spacing = { row: 3, gap: 12 };

// The paper is white whatever the app's theme: these classes have no dark variant, and the printout's colours are
// the app's light ones, so a printout looks as its running order does (Lars, 2026-12-11).

/** A comment as the running order shows one (live/OverlayChip.tsx, NOTE_CHIP): a speech bubble and grey text. */
function Comment({ text }: { text: string }) {
  return (
    <p className="mt-0.5 flex items-start gap-1 text-xs/4 text-stone-500">
      <CommentIcon className="size-3 shrink-0 mt-0.5" />
      <span className="min-w-0 whitespace-pre-line">{text}</span>
    </p>
  );
}

/** "sön 13 december · 11:00": the day and when it starts, beside the title the paper is in someone's hand for. */
function startsAt(src: PrintSource): string {
  return [src.date ? shortDate(src.date, false) : '', src.time ?? ''].filter(Boolean).join(' · ');
}

/**
 * A körschema (docs/printing.md, "Körschema"; Lars, 2026-12-11, from the mockup): the title, when it starts, the
 * description on one line and the event's note as a comment; who does what, a task's name over the person's; then
 * every point numbered, its kind a thin grey icon (Lars, 2026-12-12: the app's tiles of colour are grey blots from a
 * black-and-white printer), its comment and its overlay as the running order shows them. A grid of fixed columns, so
 * the title never slides under the icon.
 */
export function runSheetBlocks(src: PrintSource, comments: boolean, space: Spacing): Block[] {
  const when = startsAt(src);
  const blocks: Block[] = [
    {
      key: 'head',
      node: (
        <header style={{ paddingBottom: space.gap }}>
          <h1 className="text-[22px]/[1.2] font-bold text-stone-900 text-balance">{src.title}</h1>
          {when && <p className="mt-0.5 text-sm/[1.35] font-medium text-stone-900">{when}</p>}
          {src.description && <p className="mt-1.5 truncate text-[13px]/[1.4] text-stone-700">{src.description}</p>}
          {src.note && <Comment text={src.note} />}
        </header>
      ),
    },
  ];
  if (src.people.length)
    blocks.push({
      key: 'people',
      node: (
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5" style={{ paddingBottom: space.gap }}>
          {src.people.map((p, i) => (
            <div key={i} className="min-w-0">
              <dt className="text-[11px]/[1.3] text-stone-500">{p.name}</dt>
              <dd className="text-[13px]/[1.35] font-medium text-stone-900">{p.who}</dd>
            </div>
          ))}
        </dl>
      ),
    });
  src.items.forEach((item, i) => {
    const note = comments ? item.note : null;
    blocks.push({
      key: item.id,
      point: true,
      node: (
        <div className="grid grid-cols-[18px_14px_minmax(0,1fr)] items-start gap-x-2" style={{ paddingBlock: space.row }}>
          <span className="text-right text-sm/5 text-stone-600 tabular-nums">{i + 1}</span>
          <ItemGlyph type={item.type} className="mt-[3px] size-3.5 text-stone-400" />
          <div className="min-w-0">
            <p className="text-sm/5 text-stone-700">{item.title}</p>
            {note && <Comment text={note} />}
            {item.overlay && (
              <p className="mt-0.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px]/4 font-medium bg-indigo-500/12 text-indigo-600">
                  <SquaresOverlapIcon className="size-3 shrink-0" />
                  {item.overlay}
                </span>
              </p>
            )}
          </div>
        </div>
      ),
    });
  });
  return blocks;
}
