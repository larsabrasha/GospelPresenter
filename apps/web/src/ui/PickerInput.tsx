import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';

/** A date's or a time's value at the right of its row, in a grey pill, as Calendar shows one. */
// A row's size, as the field's name beside it (Lars, 2026-11-30).
const PILL = 'h-9 px-3 rounded-lg border border-transparent aria-invalid:border-red-500 bg-raised dark:bg-raised-2 text-row tabular-nums outline-none focus:ring-2 focus:ring-sky-500 dark:scheme-dark';

/** Whether the field is on its way to a value: a part of it empty, or a date's year not four digits yet (2027 is typed by way of 0002). */
const halfTyped = (el: HTMLInputElement) => el.validity.badInput || (el.type === 'date' && !!el.value && !/^[1-9]\d{3}-/.test(el.value));

function show(el: HTMLInputElement, value: string) {
  // WebKit keeps the parts typed in a field whose value is '' already; given another value first, it empties them.
  if (!value && el.validity.badInput) el.valueAsNumber = 0;
  el.value = value;
}

/**
 * A date or a time in its pill, its value set as the field's property and never as its attribute (Lars, 2026-11-29):
 * iOS's Nollställ puts a field back to its attribute, which React keeps equal to the value of a controlled field, so
 * it changed nothing; with no attribute it empties the field, and `onValue` hears ''. A `required` field emptied so
 * takes its value back instead.
 * What is typed stays in the field while it has focus (issue 186). Half typed it is no value: `onValue` hears the one
 * from before the typing, where it has heard another since, and the field shows that again once it is left. `onValue`
 * is also told whether a key gave the value, which may then be on its way to another (the 1st to the 12th).
 */
export function PickerInput({ value, onValue, className, muted, onKeyDown, onBlur, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'onKeyUp'> & { value: string; onValue: (v: string, typed: boolean) => void; muted?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  /** The value from before what is typed now, and the last one `onValue` heard. */
  const typing = useRef<{ before: string; told: string } | null>(null);
  const key = useRef(false);
  useLayoutEffect(() => {
    const el = field.current!;
    // Changed by something else than this field: what is typed here now takes the place of that.
    if (typing.current?.told !== value) typing.current = null;
    if (el.value !== value && !(halfTyped(el) && document.activeElement === el)) show(el, value);
  }, [value]);
  const tell = (v: string | null) => {
    const { before, told } = typing.current ?? { before: value, told: value };
    const next = v ?? before;
    typing.current = { before, told: next };
    if (next !== told) onValue(next, key.current);
  };
  return (
    <input
      ref={field}
      // A year of four digits: Chromium otherwise takes six, and 20270301 typed year first became another date.
      max={rest.type === 'date' ? '9999-12-31' : undefined}
      {...rest}
      className={className ?? (muted ? `${PILL} text-stone-400 dark:text-stone-500` : PILL)}
      onChange={(e) => {
        if (halfTyped(e.target)) tell(null);
        else if (!e.target.value && rest.required) show(e.target, value);
        else tell(e.target.value);
      }}
      // Space opens the calendar, and what is chosen there is not typed.
      onKeyDown={(e) => {
        key.current = e.key !== ' ';
        onKeyDown?.(e);
      }}
      onKeyUp={(e) => {
        key.current = false;
        // The last part emptied with a key: the value was '' from the first part on, so the browser says nothing.
        if (!e.currentTarget.value && !halfTyped(e.currentTarget) && !rest.required) tell('');
      }}
      onBlur={(e) => {
        // Another window in front leaves the field active here, and the typing goes on after it.
        if (document.activeElement !== e.target) {
          if (halfTyped(e.target) || !e.target.value) show(e.target, value);
          typing.current = null;
          key.current = false;
        }
        onBlur?.(e);
      }}
    />
  );
}
