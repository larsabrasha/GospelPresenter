import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLayerRoot } from './modal.tsx';

/**
 * A coloured line at the window's top, above any dialog: superadminläge's (SuperModeLine.tsx) and the demo's band
 * (demo/DemoBand.tsx). `children` draws its content, `shown` false for the copy that only keeps its room.
 */
export function TopLine({ testId, className, children }: { testId: string; className: string; children: (shown: boolean) => ReactNode }) {
  const layer = useLayerRoot();
  const [drawn, setDrawn] = useState<HTMLDivElement | null>(null);
  // The line over a modal says how tall it is (--super-line, with the notch), so a sheet the height of a phone starts
  // under it rather than under its top (ui/Dialog.tsx; Lars, 2026-12-12: it lay over Inställningar's title).
  useEffect(() => {
    if (!drawn) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => root.setProperty('--super-line', `${drawn.offsetHeight}px`));
    observer.observe(drawn);
    return () => {
      observer.disconnect();
      root.removeProperty('--super-line');
    };
  }, [drawn]);
  const line = (shown: boolean, fixed: boolean) => (
    <div
      ref={fixed ? setDrawn : undefined}
      role={shown ? 'status' : undefined}
      aria-hidden={shown ? undefined : true}
      data-testid={shown ? testId : undefined}
      className={`${fixed ? 'fixed top-0 inset-x-0 pt-[calc(env(safe-area-inset-top)+0.25rem)]' : 'relative'} ${shown ? '' : 'invisible'} z-[150] shrink-0 ${className}`}
    >
      {children(shown)}
    </div>
  );
  // At hand from Inställningar too: while a modal is open, drawn in it at the window's top, over its dimmed page (all
  // outside a modal is inert, ui/modal.tsx); in the page a copy that is not seen keeps its room.
  if (layer && layer !== document.body)
    return (
      <>
        {line(false, false)}
        {createPortal(line(true, true), layer)}
      </>
    );
  return line(true, false);
}
