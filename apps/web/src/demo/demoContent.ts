// The demo's content (docs/demo.md), added through the core's mutators on its first start and after Börja om, in the
// page's language: the songs, three services around today's, and today's Familjegudstjänst at 11:00 with its people,
// three songs, a reading, the sermon's slideshow, a comment and the Kollekt overlay; Blått as the default theme.
import { bibleId, fitWithin, IMAGE_VARIANTS, type CustomPage } from '@gp/core';
import type { Db } from '../db/db.ts';
import { language } from '../i18n.ts';
import { newId } from '../ids.ts';
import { demoContentAdded, nextGeneration } from './demo.ts';
import { DEMO_TEXTS, type DemoTexts } from './demoTexts.ts';

/** The song of today's service that has an arrangement, a comment and the overlay: its third, with a chorus. */
const ARRANGED = 2;

/** A date this many days from today, `YYYY-MM-DD`, on this device's calendar. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('sv-SE');
}

/** Adds the songs; the ids of each, and of the arranged song's arrangement (its parts, then the chorus again). */
async function addSongs(db: Db, texts: DemoTexts): Promise<{ songIds: string[]; arrangementId: string }> {
  const arrangementId = newId();
  const songs = texts.songs.map((s, i) => {
    const parts = s.parts.map(([labelText, content]) => ({ id: newId(), labelText, content }));
    const chorus = parts.find((p) => p.labelText === 'Chorus');
    const arrangements = i === ARRANGED && chorus ? [{ id: arrangementId, name: null, partIds: [...parts.map((p) => p.id), chorus.id] }] : [];
    return { id: newId(), name: s.title, author: s.authors, publisher: null, ccli: null, parts, arrangements, replaces: null };
  });
  await db.mutate('importSongs', { songs });
  return { songIds: songs.map((s) => s.id), arrangementId };
}

/** An event on `offset` days from today with a presentation of the same name; the presentation's id. */
async function addService(db: Db, name: string, offset: number, time: string, description: string | null = null): Promise<{ eventId: string; presentationId: string }> {
  const eventId = newId();
  const presentationId = newId();
  await db.mutate('createEvent', { id: eventId, title: name, date: day(offset), time, description, at: Date.now() });
  await db.mutate('createPresentationForEvent', { eventId, presentationId, name, at: Date.now() });
  return { eventId, presentationId };
}

/** Adds the songs to a presentation, in order; the id of the last item. */
async function addSongItems(db: Db, presentationId: string, songIds: string[], arranged?: { songId: string; arrangementId: string }): Promise<string[]> {
  const ids: string[] = [];
  for (const songId of songIds) {
    const itemId = newId();
    const arrangementId = arranged?.songId === songId ? arranged.arrangementId : null;
    await db.mutate('addSongToPresentation', { itemId, presentationId, songId, arrangementId, afterItemId: ids.at(-1) ?? null });
    ids.push(itemId);
  }
  return ids;
}

/** The overlay: its text at the top left, clear of a song's lines. */
async function addOverlay(db: Db, [title, text]: [string, string]): Promise<string> {
  const id = newId();
  const page: CustomPage = {
    background: null,
    backgroundPicture: null,
    backgroundPage: null,
    elements: [{ id: 'text', kind: 'text', x: 80, y: 60, w: 1200, h: 90, text, size: 56, bold: true, italic: false, align: 'left', color: null }],
  };
  await db.mutate('createOverlay', { id, title, page, at: Date.now() });
  return id;
}

/** Blått's picture (themes.ts) as the sermon's ground, so the slideshow and the songs belong together. */
function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const base = ctx.createLinearGradient(0, 0, w * 0.4, h);
  base.addColorStop(0, '#0b1f3a');
  base.addColorStop(0.6, '#071226');
  base.addColorStop(1, '#050b18');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (const [x, y, r, color] of [
    [0.3, 0.18, 0.6, 'rgba(56, 189, 248, 0.55)'],
    [0.78, 0.3, 0.5, 'rgba(129, 140, 248, 0.45)'],
    [0.55, 1.1, 0.7, 'rgba(14, 116, 144, 0.6)'],
  ] as const) {
    const glow = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * w);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Lines of `text` no wider than `width` in the context's font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The sermon's three slides, drawn here as a PDF's pages would be: its title, its points, and its verse. */
function drawSermon(s: DemoTexts['sermon']): ((ctx: CanvasRenderingContext2D) => void)[] {
  const font = (size: number, style = '') => `${style} ${size}px Helvetica, Arial, sans-serif`;
  const text = (ctx: CanvasRenderingContext2D, lines: string[], y: number, size: number, color: string, style = '') => {
    ctx.font = font(size, style);
    ctx.fillStyle = color;
    lines.forEach((line, i) => ctx.fillText(line, 180, y + i * size * 1.25));
  };
  return [
    (ctx) => {
      ctx.font = font(120, 'bold');
      const lines = wrap(ctx, s.title, 1560);
      text(ctx, lines, 480 - lines.length * 60, 120, '#ffffff', 'bold');
      text(ctx, [s.by], 520 + lines.length * 90, 48, '#bae6fd');
    },
    (ctx) => {
      text(ctx, [s.heading], 340, 80, '#ffffff', 'bold');
      s.points.forEach((p, i) => text(ctx, [`${i + 1}.  ${p}`], 520 + i * 110, 60, '#ffffff'));
    },
    (ctx) => {
      ctx.font = font(76, 'italic');
      const lines = wrap(ctx, `“${s.verse}”`, 1560);
      text(ctx, lines, 440 - lines.length * 40, 76, '#ffffff', 'italic');
      text(ctx, [s.reference], 520 + lines.length * 70, 52, '#bae6fd');
    },
  ];
}

const jpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Uint8Array>((resolve, reject) =>
    canvas.toBlob((b) => (b ? void b.arrayBuffer().then((a) => resolve(new Uint8Array(a))) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  );

/** The sermon's slideshow after `afterItemId`, as a picked PDF is added: its pages kept here as pictures. */
async function addSermon(db: Db, presentationId: string, afterItemId: string, s: DemoTexts['sermon']) {
  const { width, height } = IMAGE_VARIANTS.full;
  const thumbSize = fitWithin(width, height, IMAGE_VARIANTS.thumb.width, IMAGE_VARIANTS.thumb.height);
  const pages = [];
  for (const draw of drawSermon(s)) {
    const full = Object.assign(document.createElement('canvas'), { width, height });
    const ctx = full.getContext('2d')!;
    backdrop(ctx, width, height);
    ctx.textBaseline = 'top';
    draw(ctx);
    const thumb = Object.assign(document.createElement('canvas'), thumbSize);
    const small = thumb.getContext('2d')!;
    small.imageSmoothingQuality = 'high';
    small.drawImage(full, 0, 0, thumb.width, thumb.height);
    pages.push({ full: await jpeg(full, IMAGE_VARIANTS.full.quality), thumb: await jpeg(thumb, IMAGE_VARIANTS.thumb.quality) });
  }
  await db.addSlides({ deckId: newId(), into: { presentationId, itemId: newId(), afterItemId }, fileName: s.file, contentType: 'image/jpeg', pages });
}

/**
 * Fills a new demo database with the demo's content, in the page's language; failing, the next start takes a new one.
 * One `kept` in OPFS is marked as filled; one in memory is filled again at every start, and marks nothing.
 */
export async function addDemoContent(db: Db, kept: boolean): Promise<void> {
  try {
    await addAll(db, DEMO_TEXTS[language()]);
  } catch (e) {
    if (kept) nextGeneration();
    throw e;
  }
  if (kept) demoContentAdded();
}

async function addAll(db: Db, texts: DemoTexts) {
  const { songIds, arrangementId } = await addSongs(db, texts);
  await db.mutate('setDefaultTheme', { themeId: 'blue' });
  const overlayId = await addOverlay(db, texts.overlay);
  // The services around today's, two songs in each.
  for (const [name, offset, time] of texts.services) {
    const { presentationId } = await addService(db, name, offset, time);
    await addSongItems(db, presentationId, songIds.slice(3, 5));
  }
  // Today's: who does what, three songs (the third arranged, with a comment and the overlay), the reading and the sermon.
  const { eventId, presentationId } = await addService(db, texts.today.name, 0, texts.today.time, texts.today.description);
  for (const [name, who] of texts.tasks) await db.mutate('addEventField', { id: newId(), eventId, name, entries: [{ text: who }] });
  const items = await addSongItems(db, presentationId, songIds.slice(0, 3), { songId: songIds[ARRANGED]!, arrangementId });
  const arranged = items[ARRANGED]!;
  await db.mutate('setItemNote', { itemId: arranged, note: texts.comment });
  await db.mutate('setItemOverlay', { itemId: arranged, overlayId });
  const reading = newId();
  const { abbreviation, verses } = texts.reading;
  await db.mutate('addBibleToPresentation', {
    itemId: reading,
    presentationId,
    bibleId: bibleId(abbreviation),
    translation: abbreviation,
    verses: verses.map((t, i) => ({ b: 'JHN', c: 1, v: i + 1, t })),
    afterItemId: items[0]!,
    bookNames: language() === 'sv' ? 'sv' : 'en',
  });
  await addSermon(db, presentationId, arranged, texts.sermon);
}
