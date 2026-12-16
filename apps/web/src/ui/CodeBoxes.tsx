import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';

/**
 * One-digit boxes for a code a device shows (spec 04 §7b, §8): typing moves on, a paste spreads, Backspace goes back,
 * ← and → move. `lengths` are the code's lengths, shortest first: boxes for the shortest, and more once a digit is
 * typed past them, as a kiosk's six digits and a TV's four go in the same boxes; back to the shortest once those are
 * empty. The longest length submits by itself, a shorter one with Enter; `onDigits` hears every change.
 */
export function CodeBoxes({ lengths, label, onDigits, onComplete }: { lengths: number[]; label: string; onDigits?: (code: string) => void; onComplete: (code: string) => void }) {
  const shortest = lengths[0]!;
  const longest = lengths.at(-1)!;
  const [digits, setDigits] = useState<string[]>(() => Array<string>(shortest).fill(''));
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // A box to focus once drawn: one added by typing past the shortest is not there yet.
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    if (focusAt.current === null) return;
    boxes.current[focusAt.current]?.focus();
    focusAt.current = null;
  });
  /** The code the boxes hold: filled from the first, to a length the code may have, the rest empty; else ''. */
  const codeOf = (ds: string[]) => {
    const filled = ds.findIndex((d) => !d);
    const n = filled < 0 ? ds.length : filled;
    // Boxes emptied in the middle would join into other digits: only empty ones after the code.
    return lengths.includes(n) && ds.slice(n).every((d) => !d) ? ds.slice(0, n).join('') : '';
  };
  const change = (next: string[], focus: number) => {
    setDigits(next);
    focusAt.current = focus;
    onDigits?.(codeOf(next));
  };
  const put = (from: number, text: string) => {
    let next = [...digits];
    let at = from;
    for (const ch of text.replace(/\D/g, '')) {
      if (at >= longest) break;
      if (at >= next.length) next = [...next, ...Array<string>(lengths.find((n) => n > at)! - next.length).fill('')];
      next[at++] = ch;
    }
    change(next, Math.min(at, next.length - 1));
    if (next.length === longest && next.every((d) => d)) onComplete(next.join(''));
  };
  const complete = codeOf(digits);
  return (
    <div className="w-full flex justify-center gap-2.5" role="group" aria-label={label}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          className="flex-1 min-w-0 max-w-16 h-14 text-center text-2xl font-bold font-mono rounded-xl border border-transparent bg-stone-900/[0.06] dark:bg-white/[0.08] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label={t('pairScreen.digit', { n: i + 1 })}
          // Not by touch, where the keyboard would come up over the QR code, the usual way in (Lars, 2026-11-03).
          autoFocus={i === 0 && !matchMedia('(pointer: coarse)').matches}
          value={d}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) {
              // Backspace or Delete in a box with a digit: it is emptied, and the focus stays.
              const next = [...digits];
              next[i] = '';
              return change(next, i);
            }
            // Typed into a full box: the new digit, whichever side of the old one the caret was. After the digit in the
            // last of the shortest, the code goes on into a box of its own; a box tapped or clicked has its digit
            // selected (onFocus), so a digit typed there replaces it.
            const after = !!d && v.startsWith(d);
            put(after && i === digits.length - 1 && digits.length < longest ? i + 1 : i, after ? v.slice(d.length) : v.slice(0, 1));
          }}
          // Selected however it was reached: a click's mouseup would put a caret in place of the focus's selection.
          onFocus={(e) => e.target.select()}
          onClick={(e) => e.currentTarget.select()}
          onPaste={(e) => {
            e.preventDefault();
            put(i, e.clipboardData.getData('text'));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) {
              e.preventDefault();
              let next = [...digits];
              next[i - 1] = '';
              // Back into the shortest's boxes with the rest empty: the boxes past them go.
              if (i - 1 < shortest && next.slice(shortest).every((x) => !x)) next = next.slice(0, shortest);
              change(next, i - 1);
            } else if (e.key === 'ArrowLeft') boxes.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight') boxes.current[i + 1]?.focus();
            else if (e.key === 'Enter' && complete) onComplete(complete);
          }}
        />
      ))}
    </div>
  );
}
