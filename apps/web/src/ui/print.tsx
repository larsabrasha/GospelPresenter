import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';

/**
 * Skriv ut (Lars, 2026-11-29): `print(node)` draws `node` in a frame of its own, out of sight, and opens the system's
 * print dialog for that frame, where Spara som PDF is one of the choices on a Mac, an iPhone and Windows. `printing` is
 * the portal to render.
 *
 * A frame of its own (Lars, 2026-12-16: Skriv ut QR-kod did nothing on an iPhone): Safari waits with a page's print
 * until every request the page has open is done, and a download that runs for minutes, or a request that never ends,
 * kept it from ever coming; a frame has no requests but its own stylesheets. It has the page's stylesheets, so the
 * printout looks as it would in the page, black on white whatever the theme (app.css, `.print-root`).
 *
 * Called from a click: the node is drawn at once (flushSync) and printed in the same click, as Safari on an iPhone opens
 * no print dialog outside one (Lars, 2026-12-12). The frame stays until the next printout or the component's end:
 * Safari on an iPhone says afterprint while its dialog is still open, and draws its preview anew from the frame.
 */
export function usePrint() {
  const [printout, setPrintout] = useState<{ node: ReactNode; body: HTMLElement } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => () => frame.current?.remove(), []);
  return {
    print: (node: ReactNode) => {
      const old = frame.current;
      const next = document.createElement('iframe');
      next.dataset.testid = 'print-frame';
      next.setAttribute('aria-hidden', 'true');
      next.tabIndex = -1;
      next.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
      document.body.append(next);
      const doc = next.contentDocument!;
      doc.open();
      doc.write('<!DOCTYPE html><html><head></head><body></body></html>');
      doc.close();
      doc.documentElement.lang = document.documentElement.lang;
      for (const sheet of document.querySelectorAll('link[rel="stylesheet"], style')) doc.head.append(sheet.cloneNode(true));
      frame.current = next;
      flushSync(() => setPrintout({ node, body: doc.body }));
      old?.remove();
      next.contentWindow!.print();
    },
    printing: printout ? createPortal(<div className="print-root" data-testid="print-root">{printout.node}</div>, printout.body) : null,
  };
}
