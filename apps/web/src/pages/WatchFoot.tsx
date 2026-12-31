import type { CSSProperties, ReactNode } from 'react';
import type { Css } from '@gp/core';
import { t, type TextKey } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import type { TextSize } from '../watchTextSize.ts';

/**
 * The foot of a public output (spec 04 §6): the credits at the left, the page's buttons at the right. It stands still
 * under the text that scrolls, and does not grow with it: its measures are in px, 68 high and 52 on a phone lying down.
 */
export function WatchFoot({ credits, style, children }: { credits: string | null; style: Css; children: ReactNode }) {
  return (
    <div className="shrink-0 flex items-center gap-[8px] px-[5vw] pt-[8px] pb-[16px] [@media(height<500px)]:pt-0 [@media(height<500px)]:pb-[8px]">
      <div className="flex-1 min-w-0 break-words" style={style}>
        {credits}
      </div>
      {children}
    </div>
  );
}

const NAMES: Record<TextSize, TextKey> = { 1: 'watch.textNormal', 1.5: 'watch.textLarger', 2: 'watch.textLargest' };

/** Aa: the song larger, and round to its own size again. Drawn as the song's text (`text`), so it is seen in every theme the song is. */
export function TextSizeButton({ size, text, onClick }: { size: TextSize; text: Css; onClick: () => void }) {
  const { color, textShadow, WebkitTextStroke, paintOrder } = text as CSSProperties;
  return (
    <AppButton
      variant="plain"
      aria-label={t(NAMES[size])}
      onClick={onClick}
      className="shrink-0 size-[44px] rounded-full border border-current/30 bg-current/15 text-[18px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
      style={{ color, textShadow, WebkitTextStroke, paintOrder }}
    >
      Aa
    </AppButton>
  );
}
