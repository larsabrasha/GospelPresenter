import { useEffect, useSyncExternalStore } from 'react';
import { usePagePath } from './keepScroll.ts';

// The document's title, "Sånger – Gospel Presenter" (PLAT-R28; WCAG 2.4.2): the name of the page in front, for a screen
// reader, the browser's tabs and its history. App.tsx knows what each page is; one of something with a name of its own
// (a song, an event, a presentation) gives that name instead, under its page's path, as the page under Inställningar
// is drawn at the same time as the one in it.

const APP = 'Gospel Presenter';

/** The names pages gave themselves, by their path. */
const names = new Map<string, string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Titles the page this is drawn in `name`, while it is there; nothing while the name is not known, or outside a page. */
export function usePageName(name: string | undefined): void {
  const path = usePagePath();
  useEffect(() => {
    if (path === null || !name) return;
    names.set(path, name);
    changed();
    return () => {
      names.delete(path);
      changed();
    };
  }, [path, name]);
}

/** Titles the document `name`; with none, the app's name alone. */
export function useDocumentTitle(name: string | undefined): void {
  useEffect(() => {
    document.title = name ? `${name} – ${APP}` : APP;
  }, [name]);
}

/** Titles the document after the page at `path`: the name it gave itself, or `name`. Draws nothing. */
export function PageTitle({ path, name }: { path: string; name: string }) {
  useDocumentTitle(useSyncExternalStore(subscribe, () => names.get(path)) ?? name);
  return null;
}
