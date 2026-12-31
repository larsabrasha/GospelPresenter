// How large a visitor has made the song on a public output (LIVE-R31), as times its own size: Aa goes through the steps
// and round again. The choice belongs to the device, in localStorage as the theme (ui/theme.ts).

const KEY = 'watch-text-size';
const SIZES = [1, 1.5, 2] as const;
export type TextSize = (typeof SIZES)[number];

export function getTextSize(): TextSize {
  try {
    const kept = Number(localStorage.getItem(KEY));
    return SIZES.find((s) => s === kept) ?? 1;
  } catch {
    return 1;
  }
}

export function setTextSize(size: TextSize): void {
  try {
    localStorage.setItem(KEY, String(size));
  } catch {
    // Storage refused (a private window): the choice lasts until the page closes.
  }
}

export function nextTextSize(size: TextSize): TextSize {
  return SIZES[(SIZES.indexOf(size) + 1) % SIZES.length]!;
}
