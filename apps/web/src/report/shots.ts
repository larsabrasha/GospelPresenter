import { BUG_REPORT_LIMITS, type BugReportShots } from '@gp/core';
import { newId } from '../ids.ts';
import { decodeUpright, render } from '../media/process.ts';

// A bug report's screenshots (docs/bug-reports.md): each made a JPEG on the device, at most 1600 points wide, in two
// sizes: as large as a report's pictures may be together, and within a fifth of that, so five always fit. Which of them
// is shown and sent follows from the others there (`chosenSizes`). Drawn anew, a picture also loses what its file says
// beside it, such as where a photo was taken.

const WIDTH = 1600;
const ALL = BUG_REPORT_LIMITS.shot;
const FIFTH = ALL / BUG_REPORT_LIMITS.shots;

/** A screenshot in the report being written: its two sizes as data URLs, the same where the large one is small enough. */
export interface Shot {
  /** Its own, as two may be the same picture. */
  id: string;
  large: string;
  small: string;
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error!));
    reader.readAsDataURL(blob);
  });

/**
 * The picture as a data URL of at most `most` characters: a lower quality first, as text is read better so than in a
 * smaller picture, then smaller by as much as it is over, until it fits.
 */
async function fitted(picture: CanvasImageSource, width: number, height: number, most: number): Promise<string> {
  const drawn = async (scale: number, quality: number) =>
    dataUrl(await render(picture, { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }, 'image/jpeg', quality));
  let scale = Math.min(1, WIDTH / width);
  let url = '';
  for (const quality of [0.75, 0.55, 0.35]) {
    url = await drawn(scale, quality);
    if (url.length <= most) return url;
  }
  while (url.length > most) {
    scale *= Math.min(0.95, Math.sqrt(most / url.length));
    url = await drawn(scale, 0.35);
  }
  return url;
}

/** Both sizes of the picture; `large` when it is there already. */
async function shotOf(picture: CanvasImageSource, width: number, height: number, large?: string): Promise<Shot> {
  large ??= await fitted(picture, width, height, ALL);
  return { id: newId(), large, small: large.length <= FIFTH ? large : await fitted(picture, width, height, FIFTH) };
}

/** A picked file as a report takes it: any picture the browser can read; throws for one it cannot. */
export async function readShot(file: File): Promise<Shot> {
  const bitmap = await decodeUpright(file);
  try {    return await shotOf(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** The window as it shows now, from the desktop app; null elsewhere, or if it cannot. */
export async function captureShot(): Promise<Shot | null> {
  const take = window.gpDesktop?.capturePage;
  if (!take) return null;
  // Two frames, so the menu the report was chosen in has closed.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const url = await take();
    if (!url) return null;
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    return await shotOf(picture, picture.naturalWidth, picture.naturalHeight, url.length <= ALL ? url : undefined);
  } catch {
    return null;
  }
}

/** The data URLs shown and sent: every picture large while they fit together, else the largest small, one by one, until they do. */
export function chosenSizes(shots: Shot[]): string[] {
  const urls = shots.map((s) => s.large);
  while (urls.reduce((n, url) => n + url.length, 0) > ALL) {
    const largest = urls.reduce((at, url, i) => (url.length > urls[at]!.length ? i : at), 0);
    urls[largest] = shots[largest]!.small;
  }
  return urls;
}

/** The screenshots of a report the server answered with, in their order. */
export const shotsOf = (report: BugReportShots): string[] => [report.shot, ...(report.moreShots ?? [])].filter((s) => s !== null);
