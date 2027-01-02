// The export zip's rows through the core (views/files-legacy.ts): the tests of 2.0's TS legacy.ts, moved here with it.
import { describe, expect, it } from 'vitest';
import { LEGACY_FORMAT, LEGACY_TABLES, pdfPages, TABLES_SINCE_8, type CustomPage, type LegacyRows } from '@gp/core';
import { legacyBlobs, legacyRowsProblem, upgradeLegacyRows } from '../../src/core.ts';
import { LEGACY_FORMATS_READ, TABLES_SINCE_10, TABLES_SINCE_12, TABLES_SINCE_14 } from '../../src/legacy.ts';
import { tableInfo } from '../../src/sync-sql.ts';

const rowsWith = (overlays: LegacyRows['overlays']) => ({ ...(Object.fromEntries(LEGACY_TABLES.map((t) => [t, []])) as unknown as LegacyRows), overlays });

describe('a 1.x export of format 1', () => {
  it("makes an overlay's text and picture a page the server takes, the picture under the text", () => {
    const image = { id: 'ov-image', file_name: 'Kollekt.webp', content_type: 'image/webp', full_hash: 'f'.repeat(64), thumb_hash: 't'.repeat(64), width: 800, height: 600, created_at: 1, deleted_at: null };
    const rows = { ...rowsWith([{ id: 'ov', title: 'Kollekt', content: 'Swish\n123', image_id: 'ov-image', sort: 0 }]), images: [image] };

    const upgraded = upgradeLegacyRows(1, rows);

    const page = JSON.parse(String(upgraded.overlays[0]!.content)) as CustomPage;
    expect([legacyRowsProblem(upgraded), page.elements.map((e) => (e.kind === 'text' ? e.text : e.kind === 'image' ? e.picture.full : e.kind))]).toEqual([null, ['f'.repeat(64), 'Swish\n123']]);
  });

  it('leaves the rows of the current format as they are', () => {
    const rows = rowsWith([]);

    expect(upgradeLegacyRows(LEGACY_FORMAT, rows)).toEqual(rows);
  });
});

describe('a 1.x export of format 5', () => {
  it('gives its items no comment, so they fit the table', () => {
    const item = { id: 'I1', presentation_id: 'P', type: 'song', title: 'Sång', source_id: 'S', sort: 0, arrangement_id: null, content: null, overlay_id: null };

    const upgraded = upgradeLegacyRows(5, { ...rowsWith([]), presentation_items: [item] });

    expect([legacyRowsProblem(upgraded), upgraded.presentation_items]).toEqual([null, [{ ...item, note: null }]]);
  });
});

const page = { full: 'a'.repeat(64), thumb: 'b'.repeat(64) };
// With schema 27's field times, from the row's last change (SYNC-R23), and no seconds for each page (schema 41).
const slideshow = { id: 'I1', name: 'Predikan.pdf', pages: JSON.stringify(pdfPages([page])), created_at: 0, updated_at: 0, deleted_at: null, name_at: 0, pages_at: 0, page_seconds: null, page_seconds_at: null };
const deckItem = (content: string | null) => ({ id: 'I1', presentation_id: 'P', type: 'slides', title: 'Predikan.pdf', source_id: 'I1', sort: 0, arrangement_id: null, content, overlay_id: null });
/** The rows of a zip before format 4, with these items and decks. */
const older = (items: LegacyRows['presentation_items'], decks?: LegacyRows['custom_slides']) => {
  const rows: Record<string, unknown> = Object.fromEntries(Object.entries({ ...rowsWith([]), presentation_items: items }).filter(([t]) => t !== 'custom_slides'));
  return (decks ? { ...rows, slide_decks: decks } : rows) as Omit<LegacyRows, 'custom_slides'>;
};

describe('a 1.x export of format 2', () => {
  it("makes a deck item's pages a slideshow of the item's id, of PDF pages, which the item names", () => {
    const upgraded = upgradeLegacyRows(2, older([deckItem(JSON.stringify({ fileName: 'Predikan.pdf', pages: [page] }))]));

    expect([legacyRowsProblem(upgraded), upgraded.custom_slides, upgraded.presentation_items.map((i) => [i.type, i.source_id, i.content])]).toEqual([null, [slideshow], [['custom', 'I1', null]]]);
  });
});

describe('a 1.x export of format 3', () => {
  it('makes each deck a slideshow of PDF pages, and its item a slideshow item', () => {
    const upgraded = upgradeLegacyRows(3, older([deckItem(null)], [{ id: 'I1', name: 'Predikan.pdf', pages: JSON.stringify([page]), created_at: 0, updated_at: 0, deleted_at: null }]));

    expect([legacyRowsProblem(upgraded), upgraded.custom_slides, upgraded.presentation_items.map((i) => i.type)]).toEqual([null, [slideshow], ['custom']]);
  });
});

describe('a 1.x export of format 4', () => {
  it("makes an overlay's picture of Bilder the page's own, and a slideshow's page the current shape", () => {
    const image = { id: 'IMG', file_name: 'Kollekt.webp', content_type: 'image/webp', full_hash: 'f'.repeat(64), thumb_hash: 't'.repeat(64), width: 800, height: 600, created_at: 1, deleted_at: null };
    const element = { id: 'image', kind: 'image', x: 0, y: 0, w: 1920, h: 1080, imageId: 'IMG', fit: 'contain' };
    const content = JSON.stringify({ background: null, backgroundImageId: null, elements: [element] });
    const deck = { id: 'D', name: 'Predikan.pdf', pages: JSON.stringify([{ background: '#000000', backgroundImageId: null, backgroundPage: page, elements: [] }]), created_at: 0, updated_at: 0, deleted_at: null };
    const rows = { ...rowsWith([{ id: 'ov', title: 'Kollekt', content, image_id: null, sort: 0, updated_at: 1 }]), images: [image], custom_slides: [deck] };

    const upgraded = upgradeLegacyRows(4, rows);

    const overlay = JSON.parse(String(upgraded.overlays[0]!.content)) as CustomPage;
    expect([legacyRowsProblem(upgraded), overlay.elements[0]?.kind === 'image' && overlay.elements[0].picture]).toEqual([null, { full: 'f'.repeat(64), thumb: 't'.repeat(64) }]);
  });
});

describe('a 1.x export of any format', () => {
  it("leaves out the song parts 1.x kept of an empty ProPresenter slide's RTF header, and the arrangements' names of them", () => {
    const part = (id: string, content: string) => ({ id, song_id: 'S', sort: 0, label_id: null, content });
    const rows = {
      ...rowsWith([]),
      song_parts: [part('P1', ';;\n\\*;;'), part('P2', 'Blomma\nsten')],
      song_arrangements: [{ id: 'A', song_id: 'S', name: null, part_ids: '["P1","P2"]', sort: 0 }],
    };

    const upgraded = upgradeLegacyRows(LEGACY_FORMAT, rows);

    expect([upgraded.song_parts.map((p) => p.id), upgraded.song_arrangements.map((a) => a.part_ids)]).toEqual([['P2'], ['["P2"]']]);
  });
});

describe('an export of format 7', () => {
  it("gets format 8's tables empty: themes, videos and song materials", () => {
    const seven = Object.fromEntries(Object.entries(rowsWith([])).filter(([t]) => !(TABLES_SINCE_8 as readonly string[]).includes(t)));

    const upgraded = upgradeLegacyRows(7, seven);

    expect([upgraded.themes, upgraded.videos, upgraded.song_materials, legacyRowsProblem(upgraded)]).toEqual([[], [], [], null]);
  });
});

describe('an export of format 9', () => {
  it("gets format 10's tables empty: the planning and the histories", () => {
    const nine = Object.fromEntries(Object.entries(rowsWith([])).filter(([t]) => !(TABLES_SINCE_10 as readonly string[]).includes(t)));

    const upgraded = upgradeLegacyRows(9, nine);

    expect([TABLES_SINCE_10.map((t) => upgraded[t]), legacyRowsProblem(upgraded)]).toEqual([TABLES_SINCE_10.map(() => []), null]);
  });
});

describe('an export of format 10', () => {
  it("gets format 12's table empty: the songs' translations", () => {
    const ten = Object.fromEntries(Object.entries(rowsWith([])).filter(([t]) => !(TABLES_SINCE_12 as readonly string[]).includes(t)));

    const upgraded = upgradeLegacyRows(10, ten);

    expect([upgraded.song_part_translations, legacyRowsProblem(upgraded)]).toEqual([[], null]);
  });
});

describe('an export of format 11 or 13', () => {
  it('is not one this app reads: the numbers are a branch’s, for something else', () => {
    expect([11, 12, 13, LEGACY_FORMAT].map((f) => LEGACY_FORMATS_READ.includes(f))).toEqual([false, true, false, true]);
  });
});

describe('an export of format 12', () => {
  it("gets format 14's table empty, the slideshows' and overlays' translations, and keeps the songs'", () => {
    const song = { id: 'P1:uk', song_id: 'S', part_id: 'P1', lang: 'uk', content: 'Перший', source_text: 'Första' };
    const rows = { ...rowsWith([]), song_part_translations: [song] };
    const twelve = Object.fromEntries(Object.entries(rows).filter(([t]) => !(TABLES_SINCE_14 as readonly string[]).includes(t)));

    const upgraded = upgradeLegacyRows(12, twelve);

    expect([upgraded.text_translations, upgraded.song_part_translations, legacyRowsProblem(upgraded)]).toEqual([[], [song], null]);
  });

  it('gives its slideshows no seconds for each page, so they fit the table', () => {
    const { page_seconds, page_seconds_at, ...twelve } = slideshow;

    const upgraded = upgradeLegacyRows(12, { ...rowsWith([]), custom_slides: [twelve] });

    expect([upgraded.custom_slides, legacyRowsProblem(upgraded)]).toEqual([[{ ...twelve, page_seconds, page_seconds_at }], null]);
  });
});

describe('the tables an export holds', () => {
  it('are every synced table, so a backup lacks none', () => {
    const synced = tableInfo.map((t) => t.name);

    expect([...LEGACY_TABLES].toSorted()).toEqual(synced.toSorted());
  });
});

describe("the blobs an export's rows name", () => {
  it("names each with its row, an edited picture's original and a video's still included, and tells the videos", () => {
    const image = { id: 'img', full_hash: 'a', thumb_hash: 'b', original_full_hash: 'c', original_thumb_hash: null };
    const video = { id: 'vid', hash: 'v', still_hash: 's', thumb_hash: 't' };
    const link = { id: 'm1', hash: null };
    const pdf = { id: 'm2', hash: 'p' };

    const { named, videos } = legacyBlobs({ ...rowsWith([]), images: [image], videos: [video], song_materials: [link, pdf] } as unknown as LegacyRows);

    expect([named, [...videos]]).toEqual([
      [
        ['a', 'images img'],
        ['b', 'images img'],
        ['c', 'images img'],
        ['v', 'videos vid'],
        ['s', 'videos vid'],
        ['t', 'videos vid'],
        ['p', 'song_materials m2'],
      ],
      ['v'],
    ]);
  });
});

describe("the check of an export's rows", () => {
  const translation = { id: 'P1:uk', song_id: 'S', part_id: 'P1', lang: 'uk', content: 'Перший', source_text: 'Första' };
  it.each([
    ['as its mutators write one', {}, null],
    ['in a language there is not', { id: 'P1:xx', lang: 'xx' }, 'song_part_translations P1:xx: a translation that does not read'],
    ['with a blank text', { content: ' ' }, 'song_part_translations P1:uk: a translation that does not read'],
    ['longer than a part', { content: 'x'.repeat(5001) }, 'song_part_translations P1:uk: a translation that does not read'],
    ["whose id is not its part's and language's", { id: 'P2:uk' }, 'song_part_translations P2:uk: a translation that does not read'],
  ])('reads a translation %s', (_what, over, expected) => {
    const problem = legacyRowsProblem({ ...rowsWith([]), song_part_translations: [{ ...translation, ...over }] });

    expect(problem).toBe(expected);
  });

  const textTranslation = { id: 'CS:a:uk', owner_kind: 'slide', owner_id: 'CS', element_id: 'a', lang: 'uk', content: 'Ласкаво просимо', source_text: 'Välkommen' };
  const unread = 'text_translations CS:a:uk: a translation that does not read';
  it.each([
    ['as its mutators write one', {}, null],
    ['as long as it may be', { content: 'x'.repeat(4000) }, null],
    ['longer than that', { content: 'x'.repeat(4001) }, unread],
    ['of an original longer than a text may be', { source_text: 'x'.repeat(2001) }, unread],
    ['in a language there is not', { id: 'CS:a:xx', lang: 'xx' }, 'text_translations CS:a:xx: a translation that does not read'],
    ['with a blank text', { content: ' ' }, unread],
    ['of something that is neither a slideshow nor an overlay', { owner_kind: 'song' }, unread],
    ["whose id is not its text's and language's", { element_id: 'b' }, unread],
  ])("reads a slideshow's translation %s", (_what, over, expected) => {
    const problem = legacyRowsProblem({ ...rowsWith([]), text_translations: [{ ...textTranslation, ...over }] });

    expect(problem).toBe(expected);
  });

  it.each([
    [null, null],
    [3, null],
    [600, null],
    [2, 'custom_slides I1: seconds for each page that are not 3 to 600'],
    [601, 'custom_slides I1: seconds for each page that are not 3 to 600'],
    [7.5, 'custom_slides I1: seconds for each page that are not 3 to 600'],
    ['8', 'custom_slides I1: seconds for each page that are not 3 to 600'],
  ])("reads a slideshow's seconds for each page, %j, as its mutator does", (page_seconds, expected) => {
    const problem = legacyRowsProblem({ ...rowsWith([]), custom_slides: [{ ...slideshow, page_seconds }] });

    expect(problem).toBe(expected);
  });

  it("reads a Bible passage's translation in characters, as the slides do, so one of 50 emoji is taken", () => {
    const content = JSON.stringify({ translation: '😀'.repeat(50), slides: [[{ n: 1, t: 'I begynnelsen' }]] });
    const item = { id: 'I1', presentation_id: 'P', type: 'bible', title: '1 Mos 1:1', source_id: '', sort: 0, arrangement_id: null, content, overlay_id: null, note: null };

    const problem = legacyRowsProblem({ ...rowsWith([]), presentation_items: [item] });

    expect(problem).toBeNull();
  });
});
