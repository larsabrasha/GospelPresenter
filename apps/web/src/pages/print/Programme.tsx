import { fullDate } from '../dashboard.ts';
import type { PrintSource } from './printData.ts';
import type { Block } from './RunSheet.tsx';

/**
 * A programblad (docs/printing.md, "Programblad"; Lars, 2026-12-11): for the congregation, so no comments, notes,
 * overlays or who does what. The title and when it is, centred, the description under it, then the points in order:
 * a song or a Bible reading with its text as its slides have it, each part under its label, when `texts`; every
 * other point, and those without `texts`, by its title.
 */
export function programmeBlocks(src: PrintSource, texts: boolean): Block[] {
  const when = [src.date ? fullDate(src.date) : '', src.time ?? ''].filter(Boolean).join(' · ');
  const blocks: Block[] = [
    {
      key: 'head',
      node: (
        <header className="text-center pb-5">
          <div className="pb-[18px] border-b border-stone-300">
            <h1 className="text-[27px]/[1.15] font-bold text-stone-900 text-balance">{src.title}</h1>
            {when && <p className="mt-1.5 text-sm/[1.4] text-stone-700 first-letter:uppercase">{when}</p>}
          </div>
        </header>
      ),
    },
  ];
  if (src.description)
    blocks.push({ key: 'description', node: <p className="pb-3.5 text-center italic text-sm/[1.45] text-stone-800 whitespace-pre-line text-pretty">{src.description}</p> });
  for (const item of src.items) {
    if (!texts || !item.texts.length) {
      blocks.push({ key: item.id, point: true, node: <p className="py-2 text-[15px]/[1.4] font-semibold text-stone-900">{item.title}</p> });
      continue;
    }
    // The title goes over with its first part: never last on a page.
    blocks.push({ key: item.id, keep: true, node: <h2 className="pt-3 pb-1.5 text-base/[1.35] font-bold text-stone-900">{item.title}</h2> });
    for (const part of item.texts)
      blocks.push({
        key: `${item.id}:${part.key}`,
        node: (
          <div className="pb-2.5">
            {part.label && <p className="text-[11px]/4 font-semibold uppercase tracking-wide text-stone-500">{part.label}</p>}
            <p className="text-[15px]/[1.45] text-stone-900 whitespace-pre-line">{part.text}</p>
          </div>
        ),
      });
    if (item.credits) blocks.push({ key: `${item.id}:credits`, node: <p className="pb-3 text-xs/4 text-stone-500 whitespace-pre-line">{item.credits}</p> });
  }
  return blocks;
}
