import type { HTMLAttributes, ReactNode } from 'react';
import { AppButton } from './AppButton.tsx';
import { ChevronRightIcon } from './icons.tsx';

/**
 * A row's hover on a card: a shade darker than the page's ground, so the card stays a card (Lars, 2026-11-03: the
 * ground's own colour made it vanish).
 */
export const ROW_HOVER = 'hover:bg-stone-200/60 dark:hover:bg-white/[0.06]';

/** The › at the end of a row that opens a page, as iOS's lists. */
export function RowChevron() {
  return <ChevronRightIcon className="size-4 shrink-0 -mr-1 text-stone-400 dark:text-stone-600" />;
}

// The current app's lists: a light card of rows, with an optional small
// caption above (Components/Presentations/PresentationSection.razor, PresentationRow.razor).

/**
 * CARD unclipped, for rows with a ⋯ menu: a clipping card held the menu to itself, and one of a single row cut it to
 * nothing (Lars, 2026-12-08, Kalendrar on staging). A row with a background rounds its own corners, as the card's
 * inside is round (its radius less its 0.5px border: a whole radius left a white sliver at the corner, 2026-12-10).
 */
export const MENU_CARD = 'bg-surface dark:text-stone-100 rounded-xl border-[0.5px] border-separator';

/** The card the rows sit in; also the card for a block of content on a page. */
export const CARD = `${MENU_CARD} overflow-hidden`;

export function ListCard({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <ul className={`${CARD} ${className ?? ''}`} aria-label={label}>
      {children}
    </ul>
  );
}

/** A captioned list: "Idag", then its rows; the caption in sentence case, as iOS 26 writes it (Lars, 2026-11-02). */
export function ListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm/5 font-semibold text-stone-500 dark:text-stone-400 px-5">{title}</h2>
      <ListCard label={title}>{children}</ListCard>
    </section>
  );
}

/**
 * A row that opens something: a title, a grey line under it, and whatever goes at the end. Without `href` it opens
 * nothing (a subscribed calendar's event, docs/calendars.md): no hover, no chevron, still a stop of a roving list.
 * With `onClick` in place of `href` it is a button that does something rather than a link (a kiosk's choice, §12).
 */
export function ListLinkRow({
  href,
  title,
  subtitle,
  subtitleTitle,
  start,
  end,
  after,
  nav,
  onClick,
}: {
  href?: string;
  onClick?: () => void;
  /** What goes before the title: a presentation's date tile. */
  start?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  subtitleTitle?: string;
  end?: ReactNode;
  /** A control at the end of the row, outside the link (a button cannot sit in a link). */
  after?: ReactNode;
  /** Its place in a roving list (ui/listNav.ts `item(i)`). */
  nav?: HTMLAttributes<HTMLAnchorElement>;
}) {
  // The same element's attributes either way; a div takes no href.
  const Row = (href ? 'a' : 'div') as 'a';
  const opens = !!href || !!onClick;
  const rowClass = 'flex-1 min-w-0 flex items-center gap-3 px-5 py-3 no-underline text-inherit rounded-[inherit] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500';
  const inside = (
    <>
      {start}
      <div className="flex-1 min-w-0">
        <div className="truncate">{title}</div>
        {subtitle && (
          <div className="text-xs text-stone-400 dark:text-stone-500 truncate" title={subtitleTitle}>
            {subtitle}
          </div>
        )}
      </div>
      {end}
      {/* A row that opens a page says so, as iOS's lists do (Lars, 2026-11-03); not beside a control of its own. */}
      {!after && opens && <RowChevron />}
    </>
  );
  return (
    // The row is the hover's, edge to edge, the control after the link too (Lars, 2026-11-07: it stopped short of it).
    <li className={`flex items-center border-b border-separator last:border-b-0 first:rounded-t-[calc(var(--radius-xl)-0.5px)] last:rounded-b-[calc(var(--radius-xl)-0.5px)] ${opens ? ROW_HOVER : ''}`}>
      {onClick ? (
        <AppButton variant="plain" onClick={onClick} className={`${rowClass} text-left cursor-pointer`}>
          {inside}
        </AppButton>
      ) : (
        <Row {...nav} href={href} className={rowClass}>
          {inside}
        </Row>
      )}
      {after && <div className="shrink-0 pr-3 -ml-2">{after}</div>}
    </li>
  );
}
