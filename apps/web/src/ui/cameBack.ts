/** Whether the page now shown was gone back to: the browser's back or forward, or a ‹ (a link marked `data-back`). */
let wentBack = false;

/** Whether the page now shown was gone back to, not opened anew: a page then stands where it was scrolled to (keepScroll.ts). */
export function cameBack(): boolean {
  return wentBack;
}

/** The router's own (router.ts): a page is opened, gone `back` to or not. */
export function arrive(back: boolean): void {
  wentBack = back;
}

/** The page gone back to starts afresh from here: another of its views chosen opens as anew, not where it once stood. */
export function startAfresh(): void {
  wentBack = false;
}
