import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';

/** Every code a device shows is six digits (spec 04 LIVE-R28, LIVE-R70; spec 01 AUTH-R20), read and typed in pairs. */
const CODE_DIGITS = 6;

/** A wrong code's shake: a few px each way, smaller each time, back in place. */
const SHAKE: Keyframe[] = [0, -8, 7, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` }));

/** A code a device shows, in pairs of two, "81 63 88" (Lars, 2026-12-16): gaps drawn, not spaces, so its text is the code. */
export function CodePairs({ code, className, testId }: { code: string; className?: string; testId?: string }) {
  return (
    <div className={`flex gap-[0.6em] leading-none font-bold font-mono ${className ?? ''}`} data-testid={testId}>
      {(code.match(/.{1,2}/g) ?? []).map((pair, i) => (
        <span key={i} className="tracking-[0.15em]">
          {pair}
        </span>
      ))}
    </div>
  );
}

/**
 * Six one-digit boxes in three pairs, as the device shows its code (spec 04 §7b, §8; spec 01 AUTH-R20): typing moves on,
 * a paste spreads, Backspace goes back, ← and → move, and a tapped or clicked box has its digit selected, so a digit
 * typed there replaces it. The sixth digit submits by itself; `onDigits` hears the code once every box is filled, else ''.
 * `wrong` counts the codes refused: each new count shakes the boxes once, as a Mac's password field does (Lars,
 * 2026-12-19), on drawing too, for callers that draw new boxes after a wrong code. Still where motion is reduced: the
 * line under the boxes says it all the same.
 */
export function CodeBoxes({ label, wrong = 0, onDigits, onComplete }: { label: string; wrong?: number; onDigits?: (code: string) => void; onComplete: (code: string) => void }) {
  const [digits, setDigits] = useState<string[]>(() => Array<string>(CODE_DIGITS).fill(''));
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wrong || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    group.current?.animate(SHAKE, { duration: 400, easing: 'ease-out' });
  }, [wrong]);
  // The box to focus once drawn.
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    if (focusAt.current === null) return;
    boxes.current[focusAt.current]?.focus();
    focusAt.current = null;
  });
  const change = (next: string[], focus: number) => {
    setDigits(next);
    focusAt.current = focus;
    // Boxes emptied in the middle would join into other digits: only a full code.
    onDigits?.(next.every((d) => d) ? next.join('') : '');
  };
  const put = (from: number, text: string) => {
    const next = [...digits];
    let at = from;
    for (const ch of text.replace(/\D/g, '')) {
      if (at >= CODE_DIGITS) break;
      next[at++] = ch;
    }
    change(next, Math.min(at, CODE_DIGITS - 1));
    if (next.every((d) => d)) onComplete(next.join(''));
  };
  const box = (d: string, i: number) => (
    <input
      key={i}
      ref={(el) => {
        boxes.current[i] = el;
      }}
      className="flex-1 min-w-0 max-w-14 h-13 text-center text-2xl font-bold font-mono rounded-xl border border-transparent bg-stone-900/[0.06] dark:bg-white/[0.08] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20"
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
        // Typed into a full box: the new digit, whichever side of the old one the caret was.
        put(i, d && v.startsWith(d) ? v.slice(d.length) : v.slice(0, 1));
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
          const next = [...digits];
          next[i - 1] = '';
          change(next, i - 1);
        } else if (e.key === 'ArrowLeft') boxes.current[i - 1]?.focus();
        else if (e.key === 'ArrowRight') boxes.current[i + 1]?.focus();
        else if (e.key === 'Enter' && digits.every((x) => x)) onComplete(digits.join(''));
      }}
    />
  );
  return (
    // Narrower than the column, room at the sides on a phone (Lars, 2026-12-16).
    <div ref={group} className="w-full max-w-[20rem] mx-auto flex justify-center gap-3" role="group" aria-label={label}>
      {[0, 2, 4].map((at) => (
        <div key={at} className="flex-1 min-w-0 max-w-[7.5rem] flex justify-center gap-1.5">
          {box(digits[at]!, at)}
          {box(digits[at + 1]!, at + 1)}
        </div>
      ))}
    </div>
  );
}
