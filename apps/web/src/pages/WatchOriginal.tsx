import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { texts } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { InformationCircleIcon } from '../ui/icons.tsx';
import { useDismiss } from '../ui/useDismiss.ts';
import { footButton, surface, type LanguageChoice } from './WatchLanguage.tsx';

/** What the button says: that the `original` is shown, or `partly`; `kept`, nothing, in its place; `none`, nothing at all. */
export type OriginalPlace = 'original' | 'partly' | 'kept' | 'none';

/**
 * "Visar originalet" (LIVE-R82): said of a text that is not there in the visitor's language, and "Delvis översatt"
 * (LIVE-R85) of one that is there in part; a press says why. With nothing to say it is `kept`, unseen, so that the foot is
 * as high with a translation as without one; `none` takes no place. `slide` says which slide is shown: another one closes
 * the box. Of the box and the list of languages one is open at a time. The button is not read aloud as it comes, the box
 * is. Where the button had the focus as it went, the language gets it.
 */
export function WatchOriginal({ place, slide, choice, dark }: { place: OriginalPlace; slide: string; choice: LanguageChoice; dark: boolean }) {
  const { words, target, giveWay } = choice;
  const [openOn, setOpenOn] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const partly = place === 'partly';
  const shown = partly || place === 'original';
  const open = shown && openOn === slide && !choice.open;
  // Forgotten once another slide is there, or coming back to this one would open it again.
  if (openOn !== null && !open) setOpenOn(null);

  useLayoutEffect(() => {
    if (!shown && document.activeElement === button.current) target.current?.focus();
  }, [shown, target]);

  const press = () => {
    giveWay();
    setOpenOn(open ? null : slide);
  };
  return (
    <div className={place === 'none' ? 'hidden' : 'basis-full flex justify-center min-w-0 foot-low:order-2'}>
      <AppButton
        ref={button}
        variant="plain"
        lang={words}
        dir="ltr"
        aria-expanded={open}
        onClick={press}
        className={`${footButton(dark)} ${shown ? '' : 'invisible'} ${open ? (dark ? 'bg-stone-100 text-stone-900 ring-transparent' : 'bg-stone-800 text-white ring-transparent') : surface(dark)}`}
        data-testid="watch-original"
      >
        {texts[words][partly ? 'watch.partly' : 'watch.original']}
        <InformationCircleIcon className="size-5 shrink-0" />
      </AppButton>
      <div role="status" lang={words} dir="ltr">
        {open && <Why text={texts[words][partly ? 'watch.partlyWhy' : 'watch.originalWhy']} dark={dark} button={button} onClose={() => setOpenOn(null)} />}
      </div>
    </div>
  );
}

/** The explanation, over the song and above the foot, so that the text does not move; no higher than the song's place, and scrolls. */
function Why({ text, dark, button, onClose }: { text: string; dark: boolean; button: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, onClose, (target) => !!button.current?.contains(target)); // the button closes it itself

  useLayoutEffect(() => {
    const el = box.current!;
    const song = el.offsetParent!.previousElementSibling!; // the foot stands under it
    const fit = () => (el.style.maxHeight = `${song.clientHeight - 8}px`);
    fit();
    const sized = new ResizeObserver(fit);
    sized.observe(song);
    return () => sized.disconnect();
  }, []);

  return (
    <div
      ref={box}
      className={`absolute z-50 bottom-full inset-x-[16px] mx-auto max-w-md mb-[4px] p-[16px] rounded-2xl shadow-xl ring-1 ring-inset overflow-y-auto text-base ${dark ? 'bg-stone-800 text-stone-100 ring-white/15' : 'bg-white text-stone-900 ring-black/10'}`}
      data-testid="watch-original-why"
    >
      {text}
    </div>
  );
}
