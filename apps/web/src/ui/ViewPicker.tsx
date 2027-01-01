import type { ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from './AppButton.tsx';
import { LargeTileIcon, ListBulletIcon, Squares2x2Icon } from './icons.tsx';
import { useStoredChoice } from './SortMenu.tsx';

/**
 * How pictures, videos and slideshows show (Lars, 2026-11-05): as a list, a grid, or large, one a row at a size to
 * see them by, the same three wherever they are, in their library and in Lägg till.
 */
export type View = 'list' | 'grid' | 'large';
const VIEWS: View[] = ['list', 'grid', 'large'];

/** A picker's list (Lägg till's Bild, Video, Bildspel) in each view: rows, a grid by the dialog's width, or one a row. */
export const VIEW_LIST: Record<View, string> = {
  list: 'flex flex-col gap-1 p-1',
  grid: 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1 items-center p-1',
  large: 'flex flex-col gap-4 max-w-xl mx-auto w-full p-1',
};
/** An item of it: its picture at the left of its name, or over it. */
export const VIEW_ITEM: Record<View, string> = {
  list: 'relative px-2 py-1 flex items-center gap-3 min-w-0',
  grid: 'relative p-2 flex flex-col items-center min-w-0',
  large: 'relative p-1 flex flex-col items-center min-w-0',
};

/** This device's view for `key`, `first` when none is chosen. */
export function useView(key: string, first: View): [View, (view: View) => void] {
  const [view, setView] = useStoredChoice(key, [first, ...VIEWS.filter((v) => v !== first)]);
  return [view as View, setView];
}

/** The three views as a segmented control, as Photos' and Finder's, the one shown picked. */
export function ViewPicker({ value, onChange, className }: { value: View; onChange: (view: View) => void; className?: string }) {
  return (
    <IconSegmented
      label={t('library.layout')}
      value={value}
      onChange={onChange}
      className={className}
      options={VIEWS.map((v) => ({
        key: v,
        label: t(v === 'list' ? 'library.asList' : v === 'grid' ? 'library.asGrid' : 'library.asLarge'),
        icon: v === 'list' ? <ListBulletIcon className={BAR_ICON} /> : v === 'grid' ? <Squares2x2Icon className={BAR_ICON} /> : <LargeTileIcon className={BAR_ICON} />,
      }))}
    />
  );
}

/**
 * An icon of a page's bar: 20 px on a touch screen, where the bar's controls are 44 px high (Lars, 2026-12-12: a little
 * small on a phone); 16 px on a computer.
 */
export const BAR_ICON = 'size-4 touch:size-5';

/** A segmented control's track, and a segment, the one chosen raised in white. */
const TRACK = 'flex shrink-0 rounded-full bg-stone-200/80 dark:bg-raised p-0.5';
const segment = (on: boolean) => `flex items-center justify-center rounded-full cursor-pointer ${on ? 'bg-white dark:bg-raised-2 shadow-sm text-stone-800 dark:text-stone-100' : 'text-stone-500 dark:text-stone-400'}`;

/**
 * A segmented control of words, 44 px high on a touch screen with its track, as one of icons; where exactly one holds (Lars, 2026-12-07: Papperskorg's kinds and CCLI's filter were
 * pills, which read as filters turned on and off). Scrolls sideways where the words do not fit a phone's width.
 */
export function TextSegmented<K extends string>({ label, options, value, onChange, className }: { label: string; options: { key: K; label: string }[]; value: K; onChange: (key: K) => void; className?: string }) {
  return (
    <span className={`${TRACK} self-start max-w-full overflow-x-auto [scrollbar-width:none] ${className ?? ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <AppButton key={o.key} variant="plain" role="radio" aria-checked={value === o.key} className={`${segment(value === o.key)} h-7 touch:h-10 px-3.5 text-sm whitespace-nowrap`} onClick={() => onChange(o.key)}>
          {o.label}
        </AppButton>
      ))}
    </span>
  );
}

/**
 * A segmented control of icons, each named for screen readers and as its tooltip: the views above, the start page's. On a
 * touch screen 44 px high with its track, Apple's least for a finger, as the bar's other buttons (Lars, 2026-12-12). A
 * press has 44 px on a computer too, drawn as before (issue 84): over and under the track, and past it at its ends; a
 * segment between two others keeps its 40 px of width.
 */
export function IconSegmented<K extends string>({ label, options, value, onChange, className }: { label: string; options: { key: K; label: string; icon: ReactNode }[]; value: K; onChange: (key: K) => void; className?: string }) {
  return (
    <span className={`${TRACK} ${className ?? ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <AppButton
          key={o.key}
          variant="plain"
          role="radio"
          aria-checked={value === o.key}
          aria-label={o.label}
          title={o.label}
          className={`${segment(value === o.key)} h-8 w-10 touch:h-10 touch:w-12 relative before:absolute before:inset-x-0 before:-inset-y-1.5 first:before:-left-1 last:before:-right-1 touch:before:-inset-y-0.5`}
          onClick={() => onChange(o.key)}
        >
          {o.icon}
        </AppButton>
      ))}
    </span>
  );
}
