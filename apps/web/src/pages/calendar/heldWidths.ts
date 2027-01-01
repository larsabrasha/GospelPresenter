import { useEffect, useState } from 'react';
import { cameBack } from '../../ui/cameBack.ts';

/** A table's columns by name (`data-column` on each heading), each with its least width, or none. */
type Widths = Record<string, number>;
const NONE: Widths = {};

/** What they were as the start page was left, for the way back to it. */
let kept = NONE;

/**
 * Tabell's columns kept at least as wide as they were as the earlier weeks came (issue 156), while those are `asked`
 * for or still there: a column more, or a longer name among them, squeezed the others, a cell's line then broke in two, and the rows
 * to come moved down one by one under what stood still. The table scrolls sideways instead. `hold` measures them, right
 * before those are asked for; a window resized lets them go, as they fitted the one before.
 */
export function useHeldWidths(asked: boolean) {
  const [widths, setWidths] = useState(() => (asked && cameBack() ? kept : NONE));
  if (!asked && widths !== NONE) setWidths(NONE);
  useEffect(() => void (kept = widths), [widths]);
  useEffect(() => {
    const letGo = () => setWidths(NONE);
    addEventListener('resize', letGo);
    return () => removeEventListener('resize', letGo);
  }, []);
  const hold = (table: HTMLTableElement | null) => {
    const headings = table?.querySelectorAll<HTMLElement>('th[data-column]') ?? [];
    setWidths(Object.fromEntries([...headings].map((th) => [th.dataset.column!, th.getBoundingClientRect().width])));
  };
  return { widths, hold };
}
