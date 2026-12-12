import { BibleText } from '../../ui/SlideView.tsx';
import { fullDate } from '../dashboard.ts';
import type { PrintSource } from './printData.ts';
import type { Block } from './RunSheet.tsx';

/**
 * A programblad (docs/printing.md, "Programblad"; Lars, 2026-12-11): for the congregation, so no comments, notes,
 * overlays or who does what. The title and when it is, centred, the description under it, then the points in order:
 * a song or a Bible reading with its text as its slides have it, each part under its label, when `texts`; a
 * programme point, and those without `texts`, by its title. What is only for the screen, a picture, a video, a sound
 * or a slideshow, is left out (Lars, 2026-12-12: it says nothing on paper; a fixed rule, not another switch).
 */
const ON_PAPER = new Set<PrintSource['items'][number]['type']>(['song', 'bible', 'header']);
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
    if (!ON_PAPER.has(item.type)) continue;
    if (!texts || !item.texts.length) {
      blocks.push({ key: item.id, point: true, node: <p className="py-2 text-[15px]/[1.4] font-semibold text-stone-900">{item.title}</p> });
      continue;
    }
    // The title goes over with its first part: never last on a page.
    // A reading's credits are its reference and translation, the reference its title already: the translation goes
    // beside the title, not on a line of its own that says the title again (Lars, 2026-12-12).
    const translation = item.credits?.startsWith(`${item.title} · `) ? item.credits.slice(item.title.length + 3) : null;
    blocks.push({
      key: item.id,
      keep: true,
      node: (
        <h2 className="pt-3 pb-1.5 text-base/[1.35] font-bold text-stone-900">
          {item.title}
          {translation && <span className="ml-1.5 text-xs font-normal text-stone-500">{translation}</span>}
        </h2>
      ),
    });
    for (const part of item.texts)
      blocks.push({
        key: `${item.id}:${part.key}`,
        node: (
          <div className="pb-2.5">
            {part.label && <p className="text-[11px]/4 font-semibold uppercase tracking-wide text-stone-500">{part.label}</p>}
            {part.verses ? (
              // A verse's number raised, as the slide list has it (pages/live/SlideList.tsx), not as plain text.
              <p className="text-[15px]/[1.45] text-stone-900 [&_.verse-number]:text-[0.7em] [&_.verse-number]:text-stone-500 [&_.verse-number]:opacity-100 [&_.verse-number]:align-[0.35em]">
                <BibleText verses={part.verses} />
              </p>
            ) : (
              <p className="text-[15px]/[1.45] text-stone-900 whitespace-pre-line">{part.text}</p>
            )}
          </div>
        ),
      });
    if (item.credits && !translation) blocks.push({ key: `${item.id}:credits`, node: <p className="pb-3 text-xs/4 text-stone-500 whitespace-pre-line">{item.credits}</p> });
  }
  return blocks;
}
