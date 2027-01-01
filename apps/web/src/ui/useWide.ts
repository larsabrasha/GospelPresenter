import { useSyncExternalStore } from 'react';

/** Whether `query` matches, kept up to date as the window changes. */
function useMedia(query: MediaQueryList): boolean {
  return useSyncExternalStore(
    (on) => {
      query.addEventListener('change', on);
      return () => query.removeEventListener('change', on);
    },
    () => query.matches,
  );
}

const wideQuery = matchMedia('(min-width: 1024px)');

/** Whether the window is `lg` or wider (a computer, an iPad lying down), where the app has columns (docs/layout-2-0.md). */
export function useWide(): boolean {
  return useMedia(wideQuery);
}

const splitQuery = matchMedia('(min-width: 680px) and (min-height: 500px)');

/** Whether Inställningar has its two columns (the `split` variant in app.css): from an iPad held upright. */
export function useSplit(): boolean {
  return useMedia(splitQuery);
}

const lowQuery = matchMedia('(height < 500px)');

/** Whether the window is too low for Tabell's rows under the start page's heading: a phone lying down (Lars, 2026-12-13). */
export function useLow(): boolean {
  return useMedia(lowQuery);
}

const wholePageQuery = matchMedia('(width < 560px) and (height < 345px)');

/** Whether a presentation scrolls as one page (the `low` variant in app.css): a window zoomed in a lot (issue 80). */
export function useWholePage(): boolean {
  return useMedia(wholePageQuery);
}
