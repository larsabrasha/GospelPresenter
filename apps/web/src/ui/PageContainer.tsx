import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePhoneBarSlots } from './barSlots.ts';
import { HeaderFloatProvider, useFloatSlot } from './headerFloat.ts';
import { useSplit } from './useWide.ts';
import { t } from '../i18n.ts';
import { AppButton } from './AppButton.tsx';
import { ChevronDownIcon, ChevronLeftIcon } from './icons.tsx';
import { Dropdown } from './Dropdown.tsx';
import { ROUND_BACK } from './glass.ts';
import { KeptScroll, useKeptScroll } from './keepScroll.ts';
import { usePageName } from './pageTitle.ts';

const Filled = createContext(false);

/** Pages in a box of their own width, as the admin dialog: they fill it rather than keep their centred column. */
export const PageFill = Filled.Provider;

const Alone = createContext(false);

/** A page opened alone in Inställningar (router.ts `aloneInSettings`): its detail header has no way back. */
export const PageAlone = Alone.Provider;

const BackInBar = createContext(false);

/** A page in Inställningar's dialog, whose bar has the ‹ and the name: the detail header shows neither. */
export const PageBackInBar = BackInBar.Provider;

const BarSlot = createContext<HTMLElement | null>(null);

/** The place in Inställningar's content bar (from `lg`) where a detail page puts its name and Sparad. */
export const PageBarSlot = BarSlot.Provider;

/** What a page in Inställningar is for, shown as a card at its top (settingsLinks.ts `intro`). */
interface PageIntro {
  icon: (p: { className?: string }) => ReactNode;
  colour: string;
  text: string;
  /** Whether the card's title is in view: the dialog's bar names the page only once it has scrolled away, as iOS. */
  onTitleInView: (inView: boolean) => void;
}

const Intro = createContext<PageIntro | null>(null);

export const PageIntroProvider = Intro.Provider;

/**
 * A page's scrolling area and its centred column (Components/PageContainer.razor):
 * the window's width up to 720 px; in a `PageFill`, the full width. Its scroll is kept while
 * the page is left and come back to, `scrollPart` naming a part of a page that has its own (keepScroll.ts).
 */
export function PageContainer({ children, maxWidthClass, className, scrollPart }: { children: ReactNode; maxWidthClass?: string; className?: string; scrollPart?: string }) {
  const filled = useContext(Filled);
  const { scroller, key } = useKeptScroll(scrollPart);
  // In Inställningar the room at the foot is always there, so the floating + never covers the last row; and room at the
  // sides and between groups as iOS's inset grouped lists have it (Lars, 2026-11-03: too little white space). One room
  // between groups on every page, phone and computer (Lars, 2026-12-12: an event's groups too close on a phone; 20 px
  // outside Inställningar, 28 in it, before).
  const column = filled ? 'px-5 pt-5 pb-24 space-y-8' : `pt-8 pb-24 lg:pb-3 ${maxWidthClass ?? 'max-w-180'} mx-auto space-y-8`;
  // A StickyBar's height: what scrolls into view (a jump, a focused tile) stops below it, and `--bar` places the
  // sticky things under it (LetterIndex).
  const [bar, setBar] = useState(0);
  return (
    <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto pb-safe-0" style={{ scrollPaddingTop: bar, '--bar': `${bar}px` } as CSSProperties}>
      <BarHeight.Provider value={setBar}>
        <KeptScroll value={key}>
          <div className={`flex flex-col p-3 w-full ${column} ${className ?? ''}`}>{children}</div>
        </KeptScroll>
      </BarHeight.Provider>
    </div>
  );
}

const BarHeight = createContext<(height: number) => void>(() => {});

/**
 * What stays at the top of a PageContainer while its page scrolls: a list's search and the row under it (Lars,
 * 2026-11-06), its background reaching the column's sides, so nothing shows beside it as the list passes under.
 */
export function StickyBar({ children }: { children: ReactNode }) {
  const filled = useContext(Filled);
  const setBar = useContext(BarHeight);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setBar(el.offsetHeight));
    seen.observe(el);
    return () => {
      seen.disconnect();
      setBar(0);
    };
  }, [setBar]);
  // As far out as the column's padding (`p-3`, in a PageFill `px-5`), and 12 px above and below it, which it takes
  // from the space between, so the page lies out as it did.
  return (
    <div ref={ref} className={`sticky top-0 z-10 bg-ground -mt-3 pt-3 pb-3 flex flex-col gap-5 ${filled ? '-mx-5 px-5' : '-mx-3 px-3'}`}>
      {children}
    </div>
  );
}

/**
 * A page's heading row: its title, and its buttons at the right. `large` for a phone's large title, as iOS's. In
 * Inställningar's dialog its bar names the page (the dialog's below `lg`, the content column's from it), so the
 * title is for screen readers there, and its + floats at the column's bottom right. `beside` stands by the title, or
 * under a long one; only on a page outside Inställningar.
 */
export function PageHeader({ title, large, beside, children }: { title: string; large?: boolean; beside?: ReactNode; children?: ReactNode }) {
  const inBar = useContext(BackInBar);
  const intro = useContext(Intro);
  const float = useFloatSlot();
  const actions = children && <HeaderFloatProvider value={float}>{children}</HeaderFloatProvider>;
  if (intro)
    return (
      <>
        <IntroCard title={title} intro={intro} />
        {actions && <div className="flex items-center justify-end gap-2 px-2 -mt-2 empty:hidden">{actions}</div>}
      </>
    );
  // With the name in the bar, the row is only its actions, and none where they float: an empty row would still be
  // spaced as one, a gap above the page's first line (Lars, 2026-11-04).
  if (inBar)
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        {actions && <div className="relative flex items-center justify-end px-5 empty:hidden">{actions}</div>}
      </>
    );
  // A large title on a phone stands under its actions, as iOS's large titles do (Lars, 2026-11-30: a long church name
  // pushed + off the screen beside it).
  const heading = <h1 className={`min-w-0 text-xl/7 font-bold dark:text-stone-100 ${large ? 'max-sm:text-[34px]/tight break-words' : ''}`}>{title}</h1>;
  return (
    <div className={`relative flex items-center justify-between gap-3 px-5 ${large ? 'max-sm:flex-col-reverse max-sm:items-stretch max-sm:gap-1' : ''}`}>
      {beside ? (
        <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          {heading}
          {beside}
        </div>
      ) : (
        heading
      )}
      {actions && <div className={`flex items-center ${large ? 'max-sm:self-end' : ''}`}>{actions}</div>}
    </div>
  );
}

/** The card at the top of a page in Inställningar, as iOS's Settings: the row's icon, the page's name, what it is for. */
function IntroCard({ title, intro }: { title: string; intro: PageIntro }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { onTitleInView } = intro;
  // Before the first paint: a page opens at its top, its card in view, so the bar's name never shows for the moment
  // before the observer first answers (it blinked between pages: Lars, 2026-11-02).
  useLayoutEffect(() => {
    onTitleInView(true);
    const el = heading.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver(([entry]) => onTitleInView(!!entry?.isIntersecting));
    seen.observe(el);
    return () => {
      seen.disconnect();
      onTitleInView(false);
    };
  }, [onTitleInView]);
  return (
    <div className="flex flex-col gap-2 p-5 rounded-[22px] split:rounded-xl bg-surface border-[0.5px] border-separator">
      <span className={`size-14 split:size-11 rounded-2xl split:rounded-xl flex items-center justify-center text-white ${intro.colour}`}>
        <intro.icon className="size-8 split:size-6" />
      </span>
      <h1 ref={heading} className="mt-1 text-[22px]/7 split:text-xl/7 font-bold dark:text-stone-100">
        {title}
      </h1>
      <p className="text-[15px]/snug split:text-sm/snug text-stone-500 dark:text-stone-400 max-w-2xl">{intro.text}</p>
    </div>
  );
}

/**
 * A detail page's heading row (Components/DetailHeader.razor): the round back
 * button at the left, the title in the middle, and `saved` ("✓ Sparad", see
 * ui/AutoSave.tsx) at the right. The back button is a link with `backHref`, a
 * button with `onBack`; with neither, the title alone (Profile.razor). In Inställningar the title and Sparad go to
 * its bar at every width, and the page shows no heading of its own: never the name twice (Lars, 2026-11-04).
 */
/**
 * A page's title; with `menu`, a button with ⌄ that opens it, as the document's name in Keynote and Pages on an iPad
 * (Lars, 2026-11-26: Byt namn… there, not in Format).
 */
function Title({ title, menu, className }: { title: string; menu?: ReactNode; className: string }) {
  if (!menu) return <h1 className={className}>{title}</h1>;
  // Not cut at its edge, as `truncate` would: the menu opens out of it. The name is shortened in its own span instead.
  return (
    <h1 className={`${className.replace(/\btruncate\b/, '')} min-w-0`}>
      <Dropdown
        className="relative min-w-0"
        menuClassName="min-w-48" align="start"
        button={{ className: 'flex items-center gap-1 min-w-0 max-w-full px-1.5 py-1 rounded-lg cursor-pointer hover:bg-stone-200/70 dark:hover:bg-raised-2' }}
        trigger={
          <>
            <span className="truncate">{title}</span>
            <ChevronDownIcon className="size-4 shrink-0 text-stone-500" />
          </>
        }
      >
        {menu}
      </Dropdown>
    </h1>
  );
}

export function DetailHeader({
  backHref,
  onBack,
  title,
  menu,
  saved,
  className,
}: {
  backHref?: string;
  onBack?: () => void;
  title: string;
  /** The title's menu: the title is then a button that opens it. */
  menu?: ReactNode;
  saved?: ReactNode;
  className?: string;
}) {
  // The document's title too; not for one opened on top of its page, whose ‹ is a button.
  usePageName(onBack ? undefined : title);
  const alone = useContext(Alone);
  const inBar = useContext(BackInBar);
  const slot = useContext(BarSlot);
  // From `lg` the bar is shown, below it the page's own header: one or the other, never both.
  const wide = useSplit();
  const toBar = inBar && !!slot && wide;
  // Below `lg`, in Inställningar, the name and Sparad go to the dialog's bar.
  const phone = usePhoneBarSlots();
  const toPhoneBar = inBar && !toBar && !!phone;
  return (
    <>
      {/* In Inställningar from `lg`, the name and Sparad are in the content column's bar, as a macOS window's title. */}
      {toBar &&
        slot &&
        createPortal(
          <>
            <Title title={title} menu={menu} className="min-w-0 font-semibold text-[17px]/6 truncate" />
            {saved}
          </>,
          slot,
        )}
      {toPhoneBar && (
        <>
          {phone.title && title && createPortal(<Title title={title} menu={menu} className="min-w-0 font-semibold text-[17px]/6 truncate" />, phone.title)}
          {phone.saved && createPortal(saved, phone.saved)}
        </>
      )}
      {!toBar && !toPhoneBar && (
    <div className={`relative flex items-center justify-center min-h-10 ${className ?? ''}`}>
      {!alone && (backHref || onBack) && (
        <AppButton
          variant="plain"
          {...(backHref ? { href: backHref, 'data-back': '' } : { onClick: onBack })}
          aria-label={t('common.back')}
          title={t('common.back')}
          // Round and lifted, as every bar's button (ui/glass.ts ROUND_BACK, Lars 2026-11-05).
          className={`absolute left-0 cursor-pointer ${inBar ? 'hidden' : ''} ${ROUND_BACK}`}
        >
          <ChevronLeftIcon className="size-5" />
        </AppButton>
      )}
      <Title title={title} menu={menu} className="text-xl/7 font-bold dark:text-stone-100 truncate max-w-[60%]" />
      {saved}
    </div>
      )}
    </>
  );
}
