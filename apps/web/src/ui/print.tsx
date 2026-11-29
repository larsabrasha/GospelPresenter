import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Skriv ut (Lars, 2026-11-29): `print(node)` puts `node` in the page, out of sight, and opens the system's print
 * dialog once it is drawn, where Spara som PDF is one of the choices on a Mac, an iPhone and Windows; only it is
 * printed (app.css, `.print-root`). It goes when the dialog closes. `printing` is the portal to render.
 */
export function usePrint() {
  const [node, setNode] = useState<ReactNode>(null);
  useEffect(() => {
    if (!node) return;
    // After the frame that drew it: the browser prints what is in the page.
    const frame = requestAnimationFrame(() => {
      addEventListener('afterprint', () => setNode(null), { once: true });
      window.print();
    });
    return () => cancelAnimationFrame(frame);
  }, [node]);
  return {
    print: (n: ReactNode) => setNode(n),
    printing: node ? createPortal(<div className="print-root" data-testid="print-root">{node}</div>, document.body) : null,
  };
}
