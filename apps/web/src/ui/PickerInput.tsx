import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';

/** A date's or a time's value at the right of its row, in a grey pill, as Calendar shows one. */
// A row's size, as the field's name beside it (Lars, 2026-11-30).
const PILL = 'h-9 px-3 rounded-lg border border-transparent aria-invalid:border-red-500 bg-raised dark:bg-raised-2 text-row tabular-nums outline-none focus:ring-2 focus:ring-sky-500 dark:scheme-dark';

/**
 * A date or a time in its pill, its value set as the field's property and never as its attribute (Lars, 2026-11-29):
 * iOS's Nollställ puts a field back to its attribute, which React keeps equal to the value of a controlled field, so
 * it changed nothing; with no attribute it empties the field, and `onValue` hears ''. A `required` field emptied so
 * takes its value back instead.
 */
export function PickerInput({ value, onValue, className, muted, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange'> & { value: string; onValue: (v: string) => void; muted?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (field.current && field.current.value !== value) field.current.value = value;
  }, [value]);
  return (
    <input
      ref={field}
      {...rest}
      className={className ?? (muted ? `${PILL} text-stone-400 dark:text-stone-500` : PILL)}
      onChange={(e) => {
        if (!e.target.value && rest.required) e.target.value = value;
        else onValue(e.target.value);
      }}
    />
  );
}
