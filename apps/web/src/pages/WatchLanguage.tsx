import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { WatchLanguages } from '@gp/core';
import { language, texts, type Language } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { GlobeIcon, TickIcon } from '../ui/icons.tsx';
import { asksLanguage, directionOf, getWatchLanguage, offeredLanguages, ownName, pickLanguage, setWatchLanguage, wordsIn } from '../watchLanguage.ts';

// The choice of language on a public output (LIVE-R80): a button with the language's own name in the foot, and the list
// it opens there, in the page's flow, so it never covers the song. The measures are in px, as the foot's: in rem the
// foot of a page with doubled text took most of a small phone.

/** The focus ring, at least 3:1 to what is behind it: a light page needs the darker blue. */
const focusRing = (dark: boolean) => `focus-visible:outline-2 focus-visible:outline-offset-2 ${dark ? 'focus-visible:outline-sky-500' : 'focus-visible:outline-sky-600'}`;

/** The surface of what stands in the foot, seen on every theme: dark under a light text, light under a dark one. */
export const surface = (dark: boolean) => (dark ? 'bg-stone-800 text-stone-100 ring-white/15' : 'bg-stone-100 text-stone-900 ring-black/10');

export const footButton = (dark: boolean) => `inline-flex items-center gap-[8px] max-w-full wrap-anywhere min-h-[44px] px-[16px] py-[6px] rounded-full text-[0.9375rem]/[1.3] ring-1 ring-inset cursor-pointer ${focusRing(dark)}`;

/** What the page is read in, and its choice. */
export interface LanguageChoice {
  lang: string;
  original: string;
  offered: string[];
  /** The language of the page's own words. */
  words: Language;
  dir: 'ltr' | 'rtl';
  /** The list is open: from the start where it asks (`asksLanguage`), until "Visar originalet" is pressed, and when its button opens it. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Closes the list for something else in the foot, which has the focus. */
  giveWay: () => void;
  /** `done`: pressed, which closes the list; the arrows only move through it. */
  choose: (code: string, done: boolean) => void;
  /** The button, or while the list is open its chosen language: where the focus goes. */
  target: RefObject<HTMLButtonElement | null>;
}

/** The page's language among `languages`; null where the organisation has none to choose between. */
export function useLanguageChoice(languages: WatchLanguages | null): LanguageChoice | null {
  const [chosen, setChosen] = useState(getWatchLanguage);
  const [opened, setOpened] = useState<boolean | null>(null);
  const target = useRef<HTMLButtonElement>(null);
  const moving = useRef(false);
  const picked = languages && pickLanguage(languages, chosen, navigator.languages);
  const lang = picked?.lang;
  const open = opened ?? (!!picked && asksLanguage(languages, picked));

  // The focus follows what the visitor did: into the list, along it and back to the button. Never as the page opens.
  useLayoutEffect(() => {
    if (moving.current) target.current?.focus();
    moving.current = false;
  }, [open, lang]);

  if (!languages || !picked) return null;
  const setOpen = (to: boolean) => {
    moving.current = to !== open;
    setOpened(to);
  };
  return {
    lang: picked.lang,
    original: languages.original,
    offered: offeredLanguages(languages),
    words: wordsIn(picked, language()),
    dir: directionOf(picked.lang),
    open,
    setOpen,
    giveWay: () => setOpened(false),
    choose: (code, done) => {
      moving.current = done || code !== picked.lang;
      setWatchLanguage(code);
      setChosen(code);
      setOpened(!done);
    },
    target,
  };
}

/** The language read now, by its own name: opens the list. */
export function LanguageButton({ choice, dark }: { choice: LanguageChoice; dark: boolean }) {
  return (
    <AppButton
      ref={choice.target}
      variant="plain"
      aria-expanded={false}
      aria-label={`${texts[choice.words]['watch.chooseLanguage']}: ${ownName(choice.lang)}`}
      onClick={() => choice.setOpen(true)}
      className={`ms-auto foot-row:ms-0 foot-low:ms-0 foot-low:order-first ${footButton(dark)} ${surface(dark)}`}
      data-testid="watch-language"
    >
      <GlobeIcon className="size-5 shrink-0" />
      <span className="min-w-0" lang={choice.lang}>{ownName(choice.lang)}</span>
    </AppButton>
  );
}

const STEPS: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 };

/** The languages, each by its own name, one of them chosen: a press chooses and closes, the arrows go through them. */
export function LanguageList({ choice, dark }: { choice: LanguageChoice; dark: boolean }) {
  const { offered, lang, target } = choice;
  const list = useRef<HTMLDivElement>(null);

  // The chosen language is seen in a list that scrolls, as it opens and when the song takes some of its room.
  useLayoutEffect(() => {
    const el = list.current!;
    const show = () => {
      const chosen = target.current;
      if (chosen) el.scrollTop = chosen.offsetTop - (el.clientHeight - chosen.offsetHeight) / 2;
    };
    show();
    const sized = new ResizeObserver(show);
    sized.observe(el);
    return () => sized.disconnect();
  }, [target]);

  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return choice.setOpen(false);
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault(); // the arrows scroll the page otherwise
    const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    const by = sideways && choice.dir === 'rtl' ? -step : step;
    choice.choose(offered[(offered.indexOf(lang) + by + offered.length) % offered.length]!, false);
  };
  const on = dark ? 'bg-stone-100 text-stone-900 font-semibold' : 'bg-stone-800 text-white font-semibold';
  const off = dark ? 'bg-stone-700 text-stone-100' : 'bg-white text-stone-900 ring-1 ring-inset ring-stone-950/12';
  return (
    <div
      ref={list}
      role="radiogroup"
      lang={choice.words}
      aria-label={texts[choice.words]['watch.chooseLanguage']}
      onKeyDown={key}
      className={`relative min-h-0 flex items-start gap-[8px] p-[12px] rounded-[22px] ring-1 ring-inset max-h-[45vh] overflow-y-auto ${surface(dark)}`}
      data-testid="watch-languages"
    >
      {/* Left out where the browser's own text is so large that a language would not fit beside it. */}
      <span className="h-[44px] flex items-center px-[4px] @max-[14rem]:hidden">
        <GlobeIcon className="size-5" />
      </span>
      <div className="min-w-0 flex flex-wrap gap-[8px]">
        {offered.map((code) => (
          <AppButton
            key={code}
            ref={code === lang ? target : undefined}
            variant="plain"
            role="radio"
            aria-checked={code === lang}
            tabIndex={code === lang ? 0 : -1}
            lang={code}
            onClick={() => choice.choose(code, true)}
            className={`inline-flex items-center gap-[6px] max-w-full wrap-anywhere min-h-[44px] px-[16px] py-[6px] rounded-full text-base cursor-pointer ${focusRing(dark)} ${code === lang ? on : off}`}
          >
            {code === lang && <TickIcon className="size-4" strokeWidth={2.5} />}
            {ownName(code)}
          </AppButton>
        ))}
      </div>
    </div>
  );
}
