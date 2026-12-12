import { useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';

/**
 * Skriv ut (Lars, 2026-11-29): `print(node)` puts `node` in the page, out of sight, and opens the system's print
 * dialog, where Spara som PDF is one of the choices on a Mac, an iPhone and Windows; only it is printed (app.css,
 * `.print-root`). It goes when the dialog closes. `printing` is the portal to render. Called from a click: the node is
 * drawn at once (flushSync) and printed in the same click, as Safari on an iPhone opens no print dialog outside one
 * (Lars, 2026-12-12: printing after the next frame did nothing there).
 */
export function usePrint() {
  const [node, setNode] = useState<ReactNode>(null);
  return {
    print: (n: ReactNode) => {
      flushSync(() => setNode(n));
      addEventListener('afterprint', () => setNode(null), { once: true });
      window.print();
    },
    printing: node ? createPortal(<div className="print-root" data-testid="print-root">{node}</div>, document.body) : null,
  };
}
