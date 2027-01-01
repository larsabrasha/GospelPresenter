import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { CalendarIcon, ChevronDownIcon, ClockIcon } from './icons.tsx';
import { withMaxChars } from './maxChars.ts';
import { SearchRoom } from './SearchRoom.tsx';

/**
 * A small grey pill of a field, with an icon beside it: a calendar for a date,
 * a clock for a time (Components/SimpleInput.razor). The icon is a sibling,
 * not laid over the field: WebKit ignores padding on date and time inputs.
 */
export function SimpleInput({ icon, className, type = 'text', maxChars, onChange, ...rest }: InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; maxChars?: number }) {
  const shown = icon ?? (type === 'date' ? <CalendarIcon className="size-4" /> : type === 'time' ? <ClockIcon className="size-4" /> : null);
  const own = useId();
  const id = rest.id ?? own;
  return (
    <div
      className={`relative isolate flex items-center gap-1.5 h-9 rounded-full bg-raised text-sm focus-within:ring-2 focus-within:ring-sky-500 ${shown ? 'pl-3 pr-4' : 'px-4'} ${className ?? ''}`}
    >
      {shown && <span className="flex items-center shrink-0 pointer-events-none text-stone-400 dark:text-stone-500">{shown}</span>}
      {type === 'search' && <SearchRoom htmlFor={id} className="-inset-y-1.5 touch:inset-y-0" />}
      <input
        {...rest}
        id={id}
        onChange={withMaxChars(maxChars, onChange)}
        type={type}
        // flex-1: the field fills the pill, so a tap anywhere on a wide pill (the start page's search) lands in it.
        className={`min-w-0 flex-1 bg-transparent dark:scheme-dark text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none${type === 'date' || type === 'time' ? ' native-picker-hidden' : ''}`}
      />
    </div>
  );
}

/** The same pill as a select (Components/SimpleSelect.razor). */
export function SimpleSelect({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={`relative ${className ?? ''}`}>
      <select
        {...rest}
        className="appearance-none h-9 pl-4 pr-8 rounded-full bg-raised text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
      >
        {children}
      </select>
      <ChevronDownIcon className="size-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
    </div>
  );
}
