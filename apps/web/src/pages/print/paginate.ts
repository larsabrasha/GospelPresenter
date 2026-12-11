// A printout's blocks shared out on pages (docs/printing.md, "Pages"): each block as tall as it was measured in the
// page, never cut; a run of blocks that keep with the next goes over with it; and the last page never holds one point
// alone, so a break falls between two points rather than leaving one stranded.

export interface Measured {
  /** Its height in CSS pixels, margins included. */
  height: number;
  /** A heading that must stand on the page of what follows it (a song's title over its verses). */
  keep?: boolean;
  /** A point of the running order: the last page takes two of them, never one alone. */
  point?: boolean;
}

/** The blocks' indexes, page by page, for pages `room` pixels tall. A block taller than a page has a page of its own. */
export function paginate(blocks: Measured[], room: number): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let used = 0;
  blocks.forEach((block, i) => {
    // A heading's run comes with the block after it, so it is never last on a page.
    let need = block.height;
    for (let j = i; blocks[j]?.keep && blocks[j + 1]; j++) need += blocks[j + 1]!.height;
    if (used > 0 && used + need > room) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(i);
    used += block.height;
  });
  if (page.length) pages.push(page);
  const last = pages[pages.length - 1];
  const before = pages[pages.length - 2];
  if (last && before && last.length === 1 && blocks[last[0]!]?.point && before.length > 2 && blocks[before[before.length - 1]!]?.point) last.unshift(before.pop()!);
  return pages;
}

/**
 * Which of two layouts to print: the normal one while it fits a page or the tight one saves none, the tight one where
 * it saves a page. A printout with no tight layout (a programblad) keeps its normal one.
 */
export function fewest<T>(normal: T[][], tight?: T[][]): { pages: T[][]; tight: boolean } {
  return tight && normal.length > 1 && tight.length < normal.length ? { pages: tight, tight: true } : { pages: normal, tight: false };
}
