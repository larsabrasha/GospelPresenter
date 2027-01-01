import { useId, useLayoutEffect, useRef, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDownIcon } from './icons.tsx';
import { withMaxChars } from './maxChars.ts';

// Fields with the label inside the box, which moves up when the field has a
// value or focus (Components/FloatingInput.razor, FloatingSelect, FloatingTextarea).

const LABEL =
  'pointer-events-none absolute left-4 top-1 text-xs text-stone-500 dark:text-stone-400 transition-all peer-placeholder-shown:top-3.5 peer-placeholder-shown:text-sm peer-focus:top-1 peer-focus:text-xs';
/** What is wrong with a field, in red under it; the field names it by `id` (`aria-describedby`), so a screen reader says it there too. */
export function FieldError({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <p id={id} className={`text-sm text-red-500 dark:text-red-400 ${className ?? 'mt-1'}`} role="alert">
      {children}
    </p>
  );
}

const BOX = 'rounded-lg border dark:bg-raised dark:scheme-dark focus:outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-500/20';

export function FloatingInput({
  label,
  hideLabel,
  hasError,
  error,
  bare,
  className,
  inputClassName,
  id,
  placeholder,
  maxChars,
  onChange,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
  label: string;
  /** The most characters it takes, as the core counts them (ui/maxChars.ts). */
  maxChars?: number;
  hideLabel?: boolean;
  /** A red border, for an error the form shows itself; `error` shows it under the field. */
  hasError?: boolean;
  /** What is wrong with what is typed, in red under the field and tied to it for a screen reader. */
  error?: string | null;
  /** A row of a card of fields (ui/Group.tsx): no box of its own, its name still moving up as it is typed in. */
  bare?: boolean;
  inputClassName?: string;
}) {
  const own = useId();
  const inputId = id ?? own;
  const errorId = `${inputId}-error`;
  const wrong = hasError || !!error;
  const border = wrong ? 'border-red-500' : 'border-stone-200 dark:border-stone-600';
  const box = bare ? 'bg-transparent outline-none dark:scheme-dark' : `${BOX} ${border}`;
  return (
    <div className={`relative ${className ?? ''}`}>
      <input
        {...rest}
        onChange={withMaxChars(maxChars, onChange)}
        id={inputId}
        placeholder={hideLabel ? (placeholder ?? label) : ' '}
        aria-label={hideLabel ? label : undefined}
        aria-invalid={wrong || undefined}
        aria-describedby={error ? errorId : rest['aria-describedby']}
        className={`peer w-full h-12 px-4 ${hideLabel ? 'py-0' : 'pt-4 pb-0 placeholder-transparent'} ${box} ${bare ? 'text-row' : ''} disabled:opacity-50 disabled:cursor-default ${inputClassName ?? ''}`}
      />
      {!hideLabel && (
        // Bare, in a card's row, the empty field's name is a row's size, as the rows beside it (Lars, 2026-11-30).
        <label htmlFor={inputId} className={bare ? LABEL.replace('peer-placeholder-shown:text-sm', 'peer-placeholder-shown:text-row') : LABEL}>
          {label}
        </label>
      )}
      {error && (
        <FieldError id={errorId} className={bare ? 'px-4 pb-2' : undefined}>
          {error}
        </FieldError>
      )}
    </div>
  );
}

export function FloatingSelect({ label, className, id, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const own = useId();
  const selectId = id ?? own;
  return (
    <div className={`relative ${className ?? ''}`}>
      <select {...rest} id={selectId} className={`w-full appearance-none h-12 pt-4 pb-0 px-4 pr-10 ${BOX} border-stone-200 dark:border-stone-600 disabled:opacity-50`}>
        {children}
      </select>
      <label htmlFor={selectId} className="pointer-events-none absolute left-4 top-1 text-xs text-stone-500 dark:text-stone-400">
        {label}
      </label>
      <ChevronDownIcon className="size-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
    </div>
  );
}

/** A text area with its label in the box; `bare` has no box of its own, for text written straight into a card. */
/** Whether the browser sizes a field to its text itself (`field-sizing: content`); else `useGrow` does. */
const SIZES_ITSELF = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

/** As tall as its text, as iOS's text views grow (Lars, 2026-11-04), where the browser does not do it itself. */
function useGrow(on: boolean) {
  const area = useRef<HTMLTextAreaElement>(null);
  // After every render, as the text may have changed with it.
  useLayoutEffect(() => {
    const el = area.current;
    if (!on || SIZES_ITSELF || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  });
  return area;
}

/** A `bare` field (a song part's text) grows with its text, from three lines, and has no handle to size it. */
export function FloatingTextarea({
  label,
  className,
  id,
  rows = 4,
  bare,
  maxChars,
  onChange,
  placeholder,
  inputClassName,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; bare?: boolean; maxChars?: number; /** Classes for the area itself, after its own. */ inputClassName?: string }) {
  const own = useId();
  const areaId = id ?? own;
  const area = useGrow(!!bare);
  return (
    <div className={`relative ${className ?? ''}`}>
      <textarea
        {...rest}
        onChange={withMaxChars(maxChars, onChange)}
        ref={area}
        id={areaId}
        rows={rows}
        // In a box, the label moves by it (`peer-placeholder-shown`), so only a bare field shows one.
        placeholder={(bare && placeholder) || ' '}
        // Bare, it grows with what is written, from `rows` lines: fewer for what matters less (Lars, 2026-11-30: Anteckning).
        style={bare ? { minHeight: `calc(${rows}lh + 1.5rem)` } : undefined}
        className={`${
          bare
            ? 'block w-full px-4 py-3 bg-transparent border-0 outline-none resize-none [field-sizing:content] overflow-hidden text-row/6 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400'
            : `peer w-full pt-5 px-4 pb-2 ${BOX} border-stone-200 dark:border-stone-600 placeholder-transparent resize-y`
        } ${inputClassName ?? ''}`}
      />
      <label htmlFor={areaId} className={LABEL}>
        {label}
      </label>
    </div>
  );
}
