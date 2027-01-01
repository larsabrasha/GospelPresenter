import type { Presentation } from '@gp/core';
import { useEffect, useRef } from 'react';
import { t } from '../../i18n.ts';
import { outputWindow } from '../../live/outputWindow.ts';
import type { LiveControl } from '../../live/remote.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ctrlLabel, isMac } from '../../ui/shortcuts.ts';
import { useAppCommand } from '../../ui/appKeys.ts';
import { useConfirm } from '../../ui/Dialog.tsx';
import { handFocus } from '../../ui/focusFrom.ts';
import { ChevronDownIcon, ChevronLeftIcon, CogIcon, PlayIcon, StopIcon } from '../../ui/icons.tsx';
import { backToTemplates, cameFrom, href, parseRoute } from '../../ui/router.ts';
import { markLiveStarting, playLiveLeaving } from './liveMotion.ts';
import { SyncCloud } from '../../TopBar.tsx';
import { GREEN_SHADOW, LIFTED, RED_SHADOW, ROUND_BACK } from '../../ui/glass.ts';
import { fun, funPick } from '../../ui/playful.ts';

// Round, as every button of the 2.0 layout; on a phone an icon alone, its words for screen readers. 36 px to a mouse
// and 44 to a finger at every width, as the ‹ beside them (Lars, 2026-11-02).
const BAR_BUTTON = 'h-9 touch:h-11 touch:min-w-11 justify-center px-3.5 max-lg:px-0 max-lg:size-9 max-lg:touch:size-11 rounded-full flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer';
const ROUND = 'size-9 touch:size-11 px-0!';
/** The soft fade under a phone's bar, over what scrolls beneath it. */
const FADE = 'max-lg:after:absolute max-lg:after:inset-x-0 max-lg:after:top-full max-lg:after:h-5 max-lg:after:bg-linear-to-b max-lg:after:from-ground max-lg:after:to-transparent max-lg:after:pointer-events-none';

/**
 * A presentation's bar, one on a computer and a phone, before and while it is presented (docs/layout-2-0.md; Lars,
 * 2026-11-02: one bar, told apart by width): a round ‹ at the left; in the middle its name, LIVE while following
 * another's session, and when and where, which open the presentation's info (PresentationInfo; Lars, 2026-11-29: a
 * sheet, not a menu, and the one place for more about it); at the right Inställningar as a round
 * icon, and at the far right Starta presentation or Avsluta
 * presentation (which asks first), icon and words on a computer, the icon alone on a phone. A template has no Starta.
 */
export function PresentationBar({
  presentation,
  live,
  presenting,
  owner,
  onKioskEnd,
  canStart,
  onStart,
  onInfo,
}: {
  presentation: Presentation;
  live: LiveControl;
  presenting: boolean;
  /** This window's own session, which ■ ends; null while controlling one elsewhere, or not presenting. */
  owner: { sessionId: string } | null;
  /** On a controller of a kiosk's session: ■ ends it there, asked first (LIVE-R56). */
  onKioskEnd?: () => void;
  canStart: boolean;
  onStart: () => void;
  /** Opens the presentation's info (PresentationInfo). */
  onInfo: () => void;
}) {
  const { dialog, ask } = useConfirm();
  // Starta and Avsluta take each other's place, so the one pressed goes with the focus on it: pressed by a key
  // (`detail` 0, no click of a mouse or finger) the other gets it, and one who uses the keyboard does not start over from
  // the page's top (PLAT-R26). Not by the mouse, nor when the presentation starts or ends some other way.
  const byKey = useRef(false);
  const other = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (byKey.current) handFocus(other.current);
    byKey.current = false;
  }, [presenting]);
  // "2026-11-01 10:00 · Stora salen"; a phone has no room for the date, so it is a part of its own that hides there.
  const date = presentation.isTemplate ? null : presentation.eventDate;
  // A template has no time or place (Lars, 2026-12-07): those are an event template's.
  const rest = presentation.isTemplate ? '' : [presentation.time, presentation.location].filter(Boolean).join(' · ');
  const when = date || rest;
  // ‹ leads where the presentation was opened from (Lars, 2026-11-30: an event's Program, back to the event), a link
  // there; opened from the start page, or not from a page of the app, to the start page as before.
  const from = cameFrom();
  const fromPage = from ? parseRoute(new URL(from, location.href).pathname, new URL(from, location.href).search).page : null;
  const back = from && fromPage !== 'presentations' && fromPage !== 'presentation' ? from : null;
  const backLabel = presentation.isTemplate ? t('nav.backToTemplates') : back ? t('common.back') : t('nav.backToPresentations');
  const end = async (pressedByKey = false) => {
    if (!owner) {
      if (onKioskEnd && (await ask({ title: t('live.end'), text: t('kiosk.page.endHere'), confirm: t('live.end'), compact: true }))) onKioskEnd();
      return;
    }
    const ok = await ask({ title: funPick(t('live.end'), [t('fun.endTitle1'), t('fun.endTitle2'), t('fun.endTitle3')]), text: t('live.endText'), confirm: fun(t('live.end'), t('fun.endConfirm')), compact: true });
    if (!ok) return;
    // The picture fades and its area closes first (liveMotion.ts), then the presentation ends; at once if the page is
    // left or out of sight meanwhile. Not what another tab has started since, while this one was suspended.
    await playLiveLeaving();
    const shown = live.pointer.presentationId;
    if (shown && shown !== presentation.id) return;
    byKey.current = pressedByKey;
    live.set({ presentationId: null, itemId: null, partIndex: 0, black: false });
    // The output window closes with the presentation (Live.razor, Lars 2026-10-29); the page stays, editing.
    outputWindow().turn(false);
  };
  // ⌘. and ⌘K's Avsluta presentation, while this window presents it.
  useAppCommand('end', () => presenting && (owner || onKioskEnd) && void end());
  return (
    // On a phone it floats over the slides, with a soft fade from the page's colour under it rather than an edge, as
    // iOS 26's bars (Lars, 2026-11-02); not while presenting, when the picture stands still under it and the fade only
    // dimmed its red frame. The name in the middle of the bar, not of the room between ‹ and the buttons at the right,
    // which are wider (Lars, 2026-11-03): the sides share what is left alike, each no narrower than what is in it, and
    // a long name is cut short.
    <div
      className={`relative z-20 shrink-0 h-15 lg:h-13 lg:touch:h-15 grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-2 lg:gap-4 px-4 bg-ground lg:border-b-[0.5px] lg:border-separator ${presenting ? '' : FADE}`}
      data-testid="presentation-bar"
      data-window-bar
    >
      {dialog}
      {/* Back as iOS 27's: a round ‹ alone (Lars, 2026-11-02). */}
      {/* A template's goes back to Mallar, where templates are kept; a presentation's where it was opened from. The sync's cloud beside it, when there is one:
          the left was empty and the right full (Lars, 2026-11-05). */}
      <div className="justify-self-start flex items-center gap-3">
      <a
        href={presentation.isTemplate ? href({ page: 'templates' }) : (back ?? href({ page: 'presentations' }))}
        onClick={(e) => {
          if (!presentation.isTemplate) return;
          e.preventDefault();
          backToTemplates();
        }}
        data-back
        aria-label={backLabel}
        title={backLabel}
        className={ROUND_BACK}
      >
        <ChevronLeftIcon className="size-5" />
      </a>
      <SyncCloud />
      </div>
      {/* The page's heading, for screen readers; the button shows the name. */}
      <h1 className="sr-only">{presentation.name}</h1>
      {/* The name and the time open the presentation's info, a sheet (Lars, 2026-11-29). */}
      <AppButton
        variant="plain"
        onClick={onInfo}
        aria-haspopup="dialog"
        title={t('presentation.info')}
        className="min-w-0 max-w-full justify-self-center px-2 lg:px-4 py-1 h-11 lg:h-auto touch:min-h-11 justify-center rounded-full flex flex-col items-center cursor-pointer overflow-hidden lg:hover:bg-stone-200/60 lg:dark:hover:bg-raised-2"
        data-testid="presentation-info"
      >
        <span className="max-w-full flex items-center gap-1 lg:gap-2 whitespace-nowrap">
          <span className="text-[17px]/[22px] lg:text-[15px] font-semibold truncate">{presentation.name}</span>
          {/* LIVE only where this window has no ■ (following another's session): there the red ■ and the picture's
              red frame say it (Lars, 2026-11-02). Until the session ends, also while Släck has blacked the outputs. */}
          {presenting && !owner && (
            <span className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-red-500/15 text-red-500">
              <span className="size-1.5 rounded-full bg-red-500" />
              {t('live.badge')}
            </span>
          )}
          <ChevronDownIcon className="size-3.5 lg:size-3 shrink-0 text-stone-500" />
        </span>
        {when && (
          <span className="max-w-full truncate text-xs/4 text-stone-500 dark:text-stone-400" data-testid="schedule">
            {date && <span className="max-lg:hidden">{rest ? `${date}${presentation.time ? ' ' : ' · '}` : date}</span>}
            {rest}
          </span>
        )}
      </AppButton>
      <div className="justify-self-end flex items-center gap-3">
        {/* Inställningar next to start and stop, on a phone too. */}
        <AppButton variant="plain" href={href({ page: 'admin' })} aria-label={t('nav.admin')} title={t('nav.admin')} className={`${BAR_BUTTON} ${ROUND} ${LIFTED}`}>
          <CogIcon className="size-5" />
        </AppButton>
        {/* Start and stop at the far right: ▶ before, ■ while presented (only this window's session ends). */}
        {!presenting && canStart && (
          <AppButton
            ref={other}
            variant="plain"
            onClick={(e) => {
              byKey.current = e.detail === 0;
              markLiveStarting();
              onStart();
            }}
            // Its key in the tooltip, as Sök's: Keynote's ⌥⌘P on a Mac, PowerPoint's F5 elsewhere (both work on both).
            title={`${t('presentation.start')} (${isMac ? '⌥⌘P' : 'F5'})`}
            className={`${BAR_BUTTON} bg-emerald-500 text-white hover:bg-emerald-600 ${GREEN_SHADOW}`}>
            <PlayIcon className="size-5" />
            <span className="max-lg:sr-only">{t('presentation.start')}</span>
          </AppButton>
        )}
        {presenting && (owner || onKioskEnd) && (
          // Filled red as the question's own Avsluta presentation (Lars, 2026-11-02), as ▶ is filled green.
          <AppButton
            ref={other}
            variant="plain"
            onClick={(e) => {
              // By the mouse it does not keep the focus: given back as the question is left, ↵ twice would end it all.
              if (e.detail) e.currentTarget.blur();
              void end(e.detail === 0);
            }}
            title={`${t('live.end')} (${ctrlLabel('.')})`}
            className={`${BAR_BUTTON} bg-red-500 text-white hover:bg-red-600 ${RED_SHADOW}`}>
            <StopIcon className="size-5" />
            <span className="max-lg:sr-only">{t('live.end')}</span>
          </AppButton>
        )}
      </div>
    </div>
  );
}
