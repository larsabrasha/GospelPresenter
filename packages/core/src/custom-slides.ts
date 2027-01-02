import { z } from 'zod';
import { MEDIA_HASH } from './media.ts';
import { readStoredJson } from './stored-json.ts';
import { CANVAS } from './themes.ts';

// A slideshow's page (Bildspel, docs/custom-slides.md): texts, pictures and shapes placed freely on the 1920×1080
// stage, over a background. A colour that is null follows the presentation's theme (a text's, a line's) or is none
// (a shape's fill or outline, a page's background, which then is the theme's). A PDF's page, rendered at import, is
// a page's background picture (`backgroundPage`), so an imported PDF is a slideshow like any other. Every picture
// on a page is the slideshow's own, its blobs named on the page, as Keynote keeps its pictures: one taken from
// Bilder is a copy (the same blobs, as blobs are named by their content), so Bilder and slideshows are apart
// (Lars, 2026-11-04).

/**
 * `bytes`: a slideshow's pages, or an overlay's page, as stored (UTF-8 JSON), so no row is too large to sync: a PDF of
 * 100 pages is about 20 KB, 100 pages of 20 texts each about 0.7 MB. `unknownElement`: an element of a newer app's
 * kind, as JSON text.
 */
export const CUSTOM_LIMITS = { elements: 100, pages: 100, text: 2000, slides: 1000, bytes: 2_000_000, unknownElement: 50_000 } as const;

/** A slideshow's seconds for each page (issue 180): whole ones; null, its pages do not change by themselves. */
export const pageSecondsSchema = z.number().int().min(3).max(600).nullable();

const color = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .nullable();
/** Room around the stage, so an element can be dragged partly off it. */
const reach = (size: number) => z.number().finite().min(-2 * size).max(3 * size);

const box = {
  id: z.string().min(1).max(40),
  x: reach(CANVAS.width),
  y: reach(CANVAS.height),
  /** A line's may be negative: it runs from (x, y) to (x + w, y + h). */
  w: reach(CANVAS.width),
  h: reach(CANVAS.height),
};

const textElement = z.object({
  ...box,
  kind: z.literal('text'),
  text: z.string().max(CUSTOM_LIMITS.text),
  /** In stage pixels. */
  size: z.number().int().min(10).max(400),
  bold: z.boolean(),
  italic: z.boolean(),
  align: z.enum(['left', 'center', 'right']),
  color,
  // The rest of a theme's text look, as its editor has them (Lars, 2026-11-26: one Text panel for both). Not set, the
  // theme's song text's, as before them; `weight` set wins over `bold`, which an older app still reads.
  font: z.string().min(1).max(200).regex(/^[\w\s',-]+$/, 'a CSS font stack').optional(),
  weight: z.number().int().min(100).max(900).optional(),
  lineHeight: z.number().min(0.8).max(3).optional(),
  /** Per cent, the whole text. */
  opacity: z.number().int().min(10).max(100).optional(),
  uppercase: z.boolean().optional(),
  shadow: z.boolean().optional(),
  /** A line around each letter, as a theme's, 0 for none. */
  outline: z.number().int().min(0).max(20).optional(),
  outlineColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});
const blobHash = z.string().regex(MEDIA_HASH);
/** A picture as a page keeps it: its `full` blob, fitting 1920×1080, and its `thumb`, as a library picture has them. */
const pictureSchema = z.object({ full: blobHash, thumb: blobHash });
export type Picture = z.infer<typeof pictureSchema>;

const imageElement = z.object({
  ...box,
  kind: z.literal('image'),
  picture: pictureSchema,
  fit: z.enum(['contain', 'cover']),
  /** Every pixel not see-through in this colour, a black logo made white (Lars, 2026-11-27); none, its own colours. */
  tint: color.optional(),
});
const shapeElement = z.object({
  ...box,
  // A triangle points up, its base the box's foot; an arrow is a shaft and a head the way `direction` says, right when
  // not set, as an element is not turned (Lars, 2026-11-27).
  kind: z.enum(['rect', 'ellipse', 'triangle', 'arrow']),
  fill: color,
  stroke: color,
  strokeWidth: z.number().min(0).max(100),
  /** A rectangle's corners; the others have none. */
  radius: z.number().min(0).max(CANVAS.height / 2),
  direction: z.enum(['right', 'left', 'up', 'down']).optional(),
});
const lineElement = z.object({ ...box, kind: z.literal('line'), stroke: color, strokeWidth: z.number().min(1).max(100) });

/** The elements of the kinds this app knows, each checked whole. */
export const knownElementSchema = z.discriminatedUnion('kind', [textElement, imageElement, shapeElement, lineElement]);

/**
 * An element of a kind this app does not know, a newer app's (Lars, 2026-11-27): kept as it came (`raw`), drawn as
 * nothing on an output and as a placeholder in the editor, and saved back as it came, so an older app does not lose it.
 * Its box is its own: it can be moved and resized as any element, and `raw` takes the box back when it is saved.
 */
export interface UnknownElement {
  id: string;
  kind: 'unknown';
  x: number;
  y: number;
  w: number;
  h: number;
  raw: Record<string, unknown>;
}
export type CustomElement = z.infer<typeof knownElementSchema> | UnknownElement;

const KNOWN_KINDS = new Set<string>([textElement.shape.kind.value, imageElement.shape.kind.value, ...shapeElement.shape.kind.options, lineElement.shape.kind.value]);
const unknownBox = z.object(box);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * An element as kept or sent: one of a kind known here, checked; one of another kind, with an id and a box, as an
 * UnknownElement (at most CUSTOM_LIMITS.unknownElement as JSON); null where it does not read. One kept unknown is read
 * as itself again, its box as it was moved, so an app that knows its kind gets it back whole.
 */
export function readElement(v: unknown): CustomElement | null {
  const raw = isRecord(v) && v.kind === 'unknown' && isRecord(v.raw) ? { ...v.raw, id: v.id, x: v.x, y: v.y, w: v.w, h: v.h } : v;
  const known = knownElementSchema.safeParse(raw);
  if (known.success) return known.data;
  if (!isRecord(raw) || typeof raw.kind !== 'string' || raw.kind === 'unknown' || KNOWN_KINDS.has(raw.kind)) return null;
  if (JSON.stringify(raw).length > CUSTOM_LIMITS.unknownElement) return null;
  const at = unknownBox.safeParse(raw);
  return at.success ? { ...at.data, kind: 'unknown', raw } : null;
}

/** An element in a page as kept or sent: `readElement`'s, refused where it does not read. */
const elementSchema = z.unknown().transform((v, ctx): CustomElement => {
  const e = readElement(v);
  if (e) return e;
  ctx.addIssue({ code: 'custom', message: 'an element that does not read' });
  return z.NEVER;
});

export const customPageSchema = z.object({
  background: color,
  /** A picture filling the stage under the elements. */
  backgroundPicture: pictureSchema.nullable(),
  /** A PDF's page under the elements, fitted to the stage. */
  backgroundPage: pictureSchema.nullable(),
  elements: z.array(elementSchema).max(CUSTOM_LIMITS.elements),
});
export type CustomPage = z.infer<typeof customPageSchema>;

export const customPagesSchema = z.array(customPageSchema).min(1).max(CUSTOM_LIMITS.pages);

/** A page with nothing on it, its background the theme's. */
export const blankPage = (): CustomPage => ({ background: null, backgroundPicture: null, backgroundPage: null, elements: [] });

/** A PDF's pages as a slideshow's: each the picture of its page on black, with nothing on it yet. */
export const pdfPages = (pages: Picture[]): CustomPage[] => pages.map((p) => ({ ...blankPage(), background: '#000000', backgroundPage: { full: p.full, thumb: p.thumb } }));

// Every reader of a page checks it here, against the schemas: a slideshow's pages that do not read are one blank page,
// as Bildspel lists them, and an overlay's page that does not read is a blank one; neither names a picture. An element
// of a kind not known here is kept (UnknownElement); one that does not read at all is left out and the page kept.

/** A page as kept, without its elements that do not read; anything else as it is, for the schema to judge. */
function readableElements(v: unknown): unknown {
  if (!isRecord(v)) return v;
  return Array.isArray(v.elements) ? { ...v, elements: v.elements.filter((e) => readElement(e) !== null) } : v;
}

/** A slideshow's pages, as kept or sent, checked; pages that do not read are one blank page. */
export function readCustomPages(v: unknown): CustomPage[] {
  const read = customPagesSchema.safeParse(Array.isArray(v) ? v.map(readableElements) : v);
  return read.success ? read.data : [blankPage()];
}

/** A page (an overlay's), as kept or sent, checked; one that does not read is a blank page. */
export function readCustomPage(v: unknown): CustomPage {
  const read = customPageSchema.safeParse(readableElements(v));
  return read.success ? read.data : blankPage();
}

/** A slideshow's pages as stored (JSON text, stored-json.ts), checked. */
export function parseCustomPages(json: string | null): CustomPage[] {
  return readCustomPages(json === null ? undefined : readStoredJson(json));
}

/** An overlay's page as stored (JSON text, stored-json.ts), checked. */
export function parseCustomPage(json: string | null): CustomPage {
  return readCustomPage(json === null ? undefined : readStoredJson(json));
}

/** A text on a page, by its element's id. */
export interface PageText {
  id: string;
  text: string;
}

/** A page's texts in the order a public output shows them: top to bottom, then left to right, the blank ones left out. */
export function customPageTexts(page: CustomPage): PageText[] {
  return page.elements
    .filter((e) => e.kind === 'text')
    .filter((e) => e.text.trim())
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
    .map((e) => ({ id: e.id, text: e.text }));
}

/** A page's texts as a public output shows them, each from a line of its own. */
export const customPageText = (page: CustomPage): string =>
  customPageTexts(page)
    .map((t) => t.text.trim())
    .join('\n');

/** Every picture `pages` draw: their backgrounds' and their elements'. */
const customPagePictures = (pages: CustomPage[]): Picture[] =>
  pages.flatMap((p) => [
    ...(p.backgroundPicture ? [p.backgroundPicture] : []),
    ...(p.backgroundPage ? [p.backgroundPage] : []),
    ...p.elements.flatMap((e) => (e.kind === 'image' ? [e.picture] : [])),
  ]);

/** The blobs of every picture `pages` draw, both sizes: what a slideshow or an overlay keeps. */
export const customPageBlobs = (pages: CustomPage[]): string[] => [...new Set(customPagePictures(pages).flatMap((p) => [p.full, p.thumb]))];
