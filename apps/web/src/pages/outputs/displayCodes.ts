import { displayCode } from '@gp/core';

/** A new output code (LIVE-R30), from the browser's random source. */
export function randomDisplayCode(): string {
  return displayCode((n) => crypto.getRandomValues(new Uint8Array(n)));
}
