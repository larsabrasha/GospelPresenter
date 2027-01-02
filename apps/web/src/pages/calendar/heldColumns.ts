import { useEffect, useMemo, useState } from 'react';
import { cameBack } from '../../ui/cameBack.ts';
import type { TableData } from './data.ts';

// Tabell's columns held while the earlier weeks are `asked` for or still there (issue 156): their places and their least
// widths, so that none moves as those weeks come, or as someone writes in a column only they had. Both are kept as the
// start page is left, for the way back to it.

/** A column after the date and the title, as its heading's `data-column` says it: Lokal, Presentation or a field's. */
export const PLACE = 'where';
export const SCREEN = 'screen';
const FIELD = 'field ';
/** The name of the field a column is for. */
export const fieldOf = (column: string) => column.slice(FIELD.length);

/** The columns the rows have something in: the fields, then Lokal. */
const columnsIn = (all: TableData | undefined, rows: TableData['rows']) => [
  ...(all?.columns.filter((c) => rows.some((r) => r.cells[c])) ?? []).map((c) => FIELD + c),
  ...(rows.some((r) => r.where) ? [PLACE] : []),
];
/** Their order with nothing held: Lokal first, after the title, and Presentation last. */
const inOrder = (columns: string[]) => [...columns.filter((c) => c === PLACE), ...columns.filter((c) => c !== PLACE), SCREEN];

const SEPARATOR = '\u0000';
let keptPlaces = '';

/**
 * The columns in their order: those of `rows`, what is to come, or of the earlier rows when nothing is. While `asked`,
 * each stays where it was as the earlier weeks were asked for, though it empties or what is to come gets it too, and
 * one that comes later is put last of all, after Presentation: a cell moved among them was drawn anew, and lost the
 * focus and the name being typed in it. The same array while they are the same, so the memoised rows are not drawn again.
 */
export function useHeldPlaces(asked: boolean, all: TableData | undefined, rows: TableData['rows'], been: TableData | undefined, earlierRows: TableData['rows']): string[] {
  const [held, setHeld] = useState(() => (asked && cameBack() ? keptPlaces : ''));
  const ahead = columnsIn(all, rows);
  const past = columnsIn(been, earlierRows);
  // Nothing to come and the past not read yet: no table, and no places to hold.
  const first = rows.length ? inOrder(ahead) : earlierRows.length ? inOrder(past) : [];
  const from = asked && held ? held.split(SEPARATOR) : first;
  const key = from.length ? [...new Set([...from, ...ahead, ...past])].join(SEPARATOR) : '';
  const hold = asked ? key : '';
  if (held !== hold) setHeld(hold);
  useEffect(() => void (keptPlaces = hold), [hold]);
  return useMemo(() => (key ? key.split(SEPARATOR) : []), [key]);
}

/** The columns by name (`data-column` on each heading), each with its least width, or none. */
type Widths = Record<string, number>;
const NONE: Widths = {};
let keptWidths = NONE;

/**
 * The columns kept at least as wide as they were as the earlier weeks came: a column more, or a longer name among them,
 * squeezed the others, a cell's line then broke in two, and the rows to come moved down one by one under what stood
 * still. The table scrolls sideways instead. `hold` measures them, right before those are asked for; a window resized
 * lets them go, as they fitted the one before.
 */
export function useHeldWidths(asked: boolean) {
  const [widths, setWidths] = useState(() => (asked && cameBack() ? keptWidths : NONE));
  if (!asked && widths !== NONE) setWidths(NONE);
  useEffect(() => void (keptWidths = widths), [widths]);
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
