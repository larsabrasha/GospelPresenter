import type { FrameLocator, Page } from '@playwright/test';

/**
 * The print dialog stubbed: ui/print.tsx prints from a frame of its own, so each frame's print is replaced as the page
 * reaches the frame's window. A print keeps what the frame's `.print-root` holds (`window.printed`) and is counted
 * (`window.prints`).
 */
export async function catchPrint(page: Page) {
  await page.evaluate(() => {
    const top = window as unknown as { printed: string; prints: number };
    top.prints = 0;
    const own = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        const w = own.get!.call(this) as Window | null;
        if (w) {
          w.print = () => {
            top.prints++;
            top.printed = w.document.querySelector('.print-root')?.textContent ?? '';
          };
        }
        return w;
      },
    });
  });
}

/** How many times the page has printed since `catchPrint`. */
export const prints = (page: Page) => page.evaluate(() => (window as unknown as { prints: number }).prints);

/** The frame the last printout is drawn in. */
export const printFrame = (page: Page): FrameLocator => page.locator('[data-testid="print-frame"]').contentFrame();
