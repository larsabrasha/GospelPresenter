
// The eight colours a calendar takes (docs/calendars.md), 0 to 7 as the core keeps them (EVENT_LIMITS.calendarColors):
// Vecka's blocks, Lista's and Tabell's rows, the dot in Ny händelse and the filters, and the tick of a calendar's box.

/** A calendar's colour: its block, the block hovered, its dot, and the tick of its box. */
export interface Tone {
  block: string;
  /** Vecka's block under the mouse: its colour about twice as strong (Lars, 2026-12-13, variant A of a mockup). */
  hover: string;
  dot: string;
  accent: string;
}

// The colours differ in lightness as well as hue, and each block and row names its calendar or rooms, so colour is
// never all there is.
const TONES: Tone[] = [
  { block: 'bg-sky-500/15 text-sky-900 dark:bg-sky-400/25 dark:text-sky-100', hover: 'hover:bg-sky-500/30 dark:hover:bg-sky-400/40', dot: 'bg-sky-600', accent: '#0284c7' },
  { block: 'bg-orange-500/15 text-orange-900 dark:bg-orange-400/25 dark:text-orange-100', hover: 'hover:bg-orange-500/30 dark:hover:bg-orange-400/40', dot: 'bg-orange-600', accent: '#ea580c' },
  { block: 'bg-emerald-500/15 text-emerald-900 dark:bg-emerald-400/25 dark:text-emerald-100', hover: 'hover:bg-emerald-500/30 dark:hover:bg-emerald-400/40', dot: 'bg-emerald-600', accent: '#059669' },
  { block: 'bg-violet-500/15 text-violet-900 dark:bg-violet-400/25 dark:text-violet-100', hover: 'hover:bg-violet-500/30 dark:hover:bg-violet-400/40', dot: 'bg-violet-600', accent: '#7c3aed' },
  { block: 'bg-rose-500/15 text-rose-900 dark:bg-rose-400/25 dark:text-rose-100', hover: 'hover:bg-rose-500/30 dark:hover:bg-rose-400/40', dot: 'bg-rose-600', accent: '#e11d48' },
  { block: 'bg-amber-500/20 text-amber-900 dark:bg-amber-400/25 dark:text-amber-100', hover: 'hover:bg-amber-500/35 dark:hover:bg-amber-400/40', dot: 'bg-amber-600', accent: '#d97706' },
  { block: 'bg-teal-500/15 text-teal-900 dark:bg-teal-400/25 dark:text-teal-100', hover: 'hover:bg-teal-500/30 dark:hover:bg-teal-400/40', dot: 'bg-teal-600', accent: '#0d9488' },
  { block: 'bg-fuchsia-500/15 text-fuchsia-900 dark:bg-fuchsia-400/25 dark:text-fuchsia-100', hover: 'hover:bg-fuchsia-500/30 dark:hover:bg-fuchsia-400/40', dot: 'bg-fuchsia-600', accent: '#c026d3' },
];

/** How many colours there are to choose from. */
const TONE_COUNT = TONES.length;

/** Colour `color` (0–7); one out of range wraps, as an older device's might be. */
export const toneOf = (color: number): Tone => TONES[((Math.trunc(color) % TONES.length) + TONES.length) % TONES.length]!;

/** A new calendar's colour among `taken`'s: the first none has, else the next round. */
export const freeColor = (taken: { color: number }[]) => Array.from({ length: TONE_COUNT }, (_, i) => i).find((i) => !taken.some((c) => c.color === i)) ?? taken.length % TONE_COUNT;
