import { BUG_REPORT_LIMITS, type BugReportShots } from '@gp/core';
import { readPicked, render } from '../media/process.ts';

// A bug report's screenshots (docs/bug-reports.md): each made a JPEG on the device, at most 1600 points wide and a fifth
// of what a report's pictures may take together, so five always fit and none changes as another is added. Drawn anew, a
// picture also loses what its file says beside it, such as where a photo was taken.

const WIDTH = 1600;
const MOST = BUG_REPORT_LIMITS.shot / BUG_REPORT_LIMITS.shots;

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error!));
    reader.readAsDataURL(blob);
  });

/** The picture as a data URL within `MOST`: a lower quality first, then half the size, until it fits. */
async function fitted(picture: CanvasImageSource, width: number, height: number): Promise<string> {
  for (let scale = Math.min(1, WIDTH / width); ; scale /= 2)
    for (const quality of [0.75, 0.55, 0.35]) {
      const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
      const url = await dataUrl(await render(picture, size, 'image/jpeg', quality));
      if (url.length <= MOST) return url;
    }
}

/** A picked picture file as a report takes it; throws `ImageRefused` for one that is no picture or too large. */
export async function readShot(file: File): Promise<string> {
  const { bitmap } = await readPicked(file);
  try {
    return await fitted(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** The window as it shows now, from the desktop app; null elsewhere, or if it cannot. */
export async function captureShot(): Promise<string | null> {
  const take = window.gpDesktop?.capturePage;
  if (!take) return null;
  // Two frames, so the menu the report was chosen in has closed.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const shot = await take();
    if (!shot || shot.length <= MOST) return shot;
    const picture = new Image();
    picture.src = shot;
    await picture.decode();
    return await fitted(picture, picture.naturalWidth, picture.naturalHeight);
  } catch {
    return null;
  }
}

/** The screenshots of a report the server answered with, in their order. */
export const shotsOf = (report: BugReportShots): string[] => [report.shot, ...(report.moreShots ?? [])].filter((s) => s !== null);
