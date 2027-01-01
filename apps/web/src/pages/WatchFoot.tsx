import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Css } from '@gp/core';
import { language, texts, type Language, type TextKey } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import type { TextSize } from '../watchTextSize.ts';
import { LanguageButton, LanguageList, type LanguageChoice } from './WatchLanguage.tsx';
import { WatchOriginal } from './WatchOriginal.tsx';

const LOW = '[@media(height<500px)]:pt-0 [@media(height<500px)]:pb-[8px]';

/**
 * The foot of a public output (spec 04 §6): the credits at the left, the page's buttons at the right. It stands still
 * under the text that scrolls, and does not grow with it: its measures are in px, 68 high and 52 on a phone lying down.
 */
export function WatchFoot({ credits, style, children }: { credits: string | null; style: Css; children: ReactNode }) {
  return (
    <div className={`shrink-0 flex items-center gap-[8px] px-[5vw] pt-[8px] pb-[16px] ${LOW}`}>
      <div className="flex-1 min-w-0 break-words" style={style}>
        {credits}
      </div>
      {children}
    </div>
  );
}

/**
 * The foot where there are languages to choose between: "Visar originalet" on a row of its own over the credits and the
 * buttons, 120 high, and on a phone lying down between them, 52 high (LIVE-R82). Everything else in it is as above. On a
 * page zoomed in there is little room: the list gets what the song leaves and scrolls, alone in the foot where it is
 * lowest, and long credits scroll as well. There the closed foot scrolls too, by itself, so that nothing in it is out of
 * reach and the song stays; its rows come the other way up, the language first, which is seen without scrolling.
 */
export function LanguageFoot({ choice, dark, original, slide, credits, style, children }: { choice: LanguageChoice; dark: boolean; original: 'shown' | 'kept' | 'none'; slide: string; credits: string | null; style: Css | undefined; children: ReactNode }) {
  // Lying down the button is in the middle of the page, the sides as wide as each other until the right one needs more.
  const columns = original === 'none' ? 'foot-row:grid-cols-[minmax(0,1fr)_auto]' : 'foot-row:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]';
  const row = useRef<HTMLDivElement>(null);
  // From its top at each slide, as the song: the language is seen again after "Visar originalet" was scrolled to.
  useLayoutEffect(() => {
    row.current!.scrollTop = 0;
  }, [slide]);
  return (
    <div className={`relative min-h-0 flex flex-col gap-[8px] px-[5vw] pt-[8px] pb-[16px] ${LOW}`} data-testid="watch-foot">
      {/* The 4 px where it scrolls are for the focus ring, which it would cut off. */}
      <div ref={row} className={`shrink-0 flex flex-wrap foot-row:grid ${columns} items-center gap-[8px] foot-low:shrink foot-low:min-h-0 foot-low:overflow-y-auto foot-low:flex-row-reverse foot-low:-m-[4px] foot-low:p-[4px] ${choice.open ? '[@media(height<300px)]:hidden' : ''}`}>
        <WatchOriginal place={original} slide={slide} choice={choice} dark={dark} />
        <div className="flex-1 basis-[7em] min-w-0 break-words foot-row:order-first foot-low:order-1 [@media(width<300px)]:max-h-[25vh] [@media(width<300px)]:overflow-y-auto" style={style}>
          <bdi lang={choice.original}>{credits}</bdi>
        </div>
        {/* Standing, the two go to a row of their own one by one, where the page is too narrow for them. */}
        <div className="contents foot-row:flex items-center justify-end gap-[8px]" lang={choice.words}>
          {children}
          {!choice.open && <LanguageButton choice={choice} dark={dark} />}
        </div>
      </div>
      {choice.open && (
        <div className="@container min-h-[68px] flex flex-col">
          <LanguageList choice={choice} dark={dark} />
        </div>
      )}
    </div>
  );
}

const NAMES: Record<TextSize, TextKey> = { 1: 'watch.textNormal', 1.5: 'watch.textLarger', 2: 'watch.textLargest' };

/** Aa: the song larger, and round to its own size again. Drawn as the song's text (`text`), so it is seen in every theme the song is. */
export function TextSizeButton({ size, text, words = language(), onClick }: { size: TextSize; text: Css; words?: Language; onClick: () => void }) {
  const { color, textShadow, WebkitTextStroke, paintOrder } = text as CSSProperties;
  return (
    <AppButton
      variant="plain"
      aria-label={texts[words][NAMES[size]]}
      onClick={onClick}
      className="shrink-0 size-[44px] rounded-full border border-current/30 bg-current/15 text-[18px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
      style={{ color, textShadow, WebkitTextStroke, paintOrder }}
    >
      Aa
    </AppButton>
  );
}
