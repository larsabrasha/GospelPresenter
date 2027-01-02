import type { CustomPage, Slide, Theme } from '@gp/core';
import { useEffect, useState, type ReactNode } from 'react';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { LIFTED } from '../../ui/glass.ts';
import { BlackScreenIcon } from '../../ui/icons.tsx';
import { SlideView } from '../../ui/SlideView.tsx';
import type { Players } from '../presentation-editor/ItemParts.tsx';
import type { VideoControl } from '../../live/video.ts';
import { FollowingVideo, useVideoSrc } from '../../ui/FollowingVideo.tsx';
import { MediaControls } from './MediaControls.tsx';

/** This machine's clock: the video's state is on it too. */
const now = () => Date.now();

/**
 * The video shown, muted, following the one that plays in the primary output or this window (playback.ts), as an
 * output window that is not the primary does (Lars, 2026-11-07). A controller, which plays nothing, keeps the still.
 */
function PictureVideo({ control }: { control: VideoControl }) {
  const [video, setVideo] = useState(() => control.live?.() ?? null);
  // A new state on every change of the video (play, pause, seek, another item), not on every tick.
  useEffect(() => control.subscribe(() => setVideo(control.live?.() ?? null)), [control]);
  const src = useVideoSrc(video);
  return <FollowingVideo key={video?.hash} src={src} video={video} clock={now} tap={false} />;
}

/**
 * The picture shown and Släck under it, the same on a phone and a computer (docs/layout-2-0.md): a red ring while
 * the outputs show it, grey while Släck has blacked them; Släck a lifted capsule of plain text, as iOS 27's player.
 * Släck only blacks the outputs; a part chosen or a key shows one again, as ProPresenter's Clear. No arrows beside it,
 * on a phone or a computer: a part is shown by a tap or a click on it, or by the keys (Lars, 2026-11-03 on a phone,
 * 2026-11-08 on a computer). An audio or video slide shown has its controls over the picture (MediaControls), with
 * `players` and the shown item's `itemId`. The picture is
 * `data-live-picture`, which fades in after Starta presentation once its area has taken its room (liveMotion.ts,
 * called by the area's owner).
 */
export function LivePicture({
  slide,
  theme,
  overlay,
  black,
  onClear,
  testId,
  maxWidthClass = 'max-w-[640px]',
  trailing,
  players,
  itemId = null,
  beside = false,
}: {
  slide: Slide | null;
  theme: Theme;
  overlay: CustomPage | null;
  black: boolean;
  onClear: () => void;
  testId?: string;
  /** How wide the picture may grow; a phone caps it by the screen's height. */
  maxWidthClass?: string;
  /** With `beside`: a phone's Visning, as wide as Släck. */
  trailing?: ReactNode;
  /** While presenting: the session's audio and video, which the controls drive. */
  players?: Players;
  itemId?: string | null;
  /** The slide ↵ shows, outlined in blue (useEditorKeys.ts): said in the picture's middle, clear of its controls, so a slip is seen before it shows. */
  /**
   * A phone held upright: the picture small at the left, Släck at its right and `trailing` under Släck, so the running
   * order keeps the room to scroll (Lars, 2026-11-08); lying down, the picture over a row of the two, and no higher than
   * leaves that row (44 px and the 12 over it) in view in its column, the size container of PhoneLive (issue 139).
   */
  beside?: boolean;
}) {
  const picture = (
      <div data-live-picture className={`@container relative ${beside ? 'w-1/2 shrink-0 lying:w-full' : 'w-full'} ${maxWidthClass} ${beside ? 'lying:max-w-[min(640px,calc((100cqh-3.5rem)*16/9))]' : ''} aspect-video ${beside ? 'rounded-xl lying:rounded-2xl' : 'rounded-2xl'} overflow-hidden ring-2 ${black ? 'ring-stone-500' : 'ring-red-500'}`} data-testid={testId}>
        <SlideView slide={slide} theme={theme} label={false} overlay={overlay} black={black} video={players?.video?.live && <PictureVideo control={players.video} />} />
        {players && itemId && slide && <MediaControls slide={slide} itemId={itemId} players={players} />}
        {/* Släck's own symbol over the black picture, and the way back under it, as the synthetic Sunday's volunteers
            could not tell it was still on once another item was chosen (Lars, 2026-12-20: the symbol, not a word, so
            the picture repeats the button). The word is there for a screen reader. It fades in as the black's fade ends
            (BLACK_FADE_MS), not over the slide still fading out. */}
        {black && (
          <div role="status" className="absolute inset-0 z-70 flex flex-col items-center justify-center gap-1 @[240px]:gap-1.5 px-3 text-center pointer-events-none transition-opacity duration-200 delay-300 starting:opacity-0">
            <BlackScreenIcon className="size-6 @[240px]:size-9 text-white/70" />
            <span className="sr-only">{t('live.blackedOut')}</span>
            <span className="text-[11px] @[240px]:text-sm text-white/70">{t('live.blackedOutHint')}</span>
          </div>
        )}
      </div>
  );

  const clear = (wide: string) => (
    <AppButton
      variant="plain"
      aria-pressed={black}
      disabled={black}
      onClick={onClear}
      className={`h-11 lg:h-9 lg:touch:h-11 ${wide} rounded-full flex items-center justify-center gap-2 text-[15px] lg:text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default ${LIFTED}`}
    >
      {/* A symbol and a word, as Apple marks what matters most on a screen (Lars, 2026-11-04: was Släck, then Släck). */}
      <BlackScreenIcon className={`size-5 shrink-0 ${beside ? 'max-sm:lying:hidden' : ''}`} />
      {t('live.clear')}
    </AppButton>
  );
  if (beside)
    return (
      <div className="flex items-center gap-3 lying:flex-col">
        {picture}
        <div role="toolbar" aria-label={t('live.outputs')} className="flex-1 min-w-0 flex flex-col gap-2 lying:w-full lying:flex-row lying:justify-center">
          {clear(`w-full px-2 lying:w-auto lying:flex-1 ${trailing ? '' : 'lying:max-w-36'}`)}
          {trailing}
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3 items-center">
      {picture}
      {/* Släck in the middle; the picture stays free of buttons (Lars, 2026-11-02). */}
      <div role="toolbar" aria-label={t('live.outputs')}>
        {clear('min-w-36 px-6')}
      </div>
    </div>
  );
}
