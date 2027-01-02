import { describe, expect, it } from 'vitest';
import {
  blankPage,
  CLASSIC,
  themeOfReport,
  CANVAS_PAGE_MAX,
  canvasOfPublicSlide,
  CUSTOM_LIMITS,
  fitShownTranslations,
  fitTranslations,
  LIVE_MESSAGE_MAX,
  OVERLAY_LIMITS,
  liveClientMessageSchema,
  PUBLIC_SLIDE_LIMITS,
  PUBLIC_TRANSLATIONS_MAX,
  publicSlideSchema,
  toCanvas,
  toPublicSlide,
  type LiveOwnState,
  type CustomPage,
  type PublicSlide,
} from '@gp/core';

/** A page of `n` texts, each `text`, over a picture. */
function pageOf(n: number, text: string): CustomPage {
  const element = (i: number) => ({ id: `t${i}`, kind: 'text' as const, x: 0, y: i, w: 100, h: 100, text, size: 96, bold: false, italic: false, align: 'center' as const, color: null });
  return { ...blankPage(), backgroundPicture: { full: 'a'.repeat(64), thumb: 'b'.repeat(64) }, elements: Array.from({ length: n }, (_, i) => element(i)) };
}

describe('live reports', () => {
  it('the largest valid report fits the server limit, even when every character needs escaping', () => {
    const worst = '\u0001'; // JSON writes it as \u0001: six characters for one
    const id = 'x'.repeat(100);
    // The largest pages a canvas carries: as many of the longest texts as the cut leaves.
    const page = toCanvas(null, CLASSIC, pageOf(CUSTOM_LIMITS.elements, worst.repeat(CUSTOM_LIMITS.text))).overlay!;
    const half = [{ lang: 'uk', text: worst.repeat(Math.floor((PUBLIC_TRANSLATIONS_MAX / 2 - 50) / 6)), originalLines: [0] }];
    const state: LiveOwnState = {
      sessionId: id,
      presentationId: id,
      presentationName: worst.repeat(200),
      deviceName: worst.repeat(100),
      remote: true,
      pointer: { itemId: id, partIndex: 10_000, black: false, overlayId: id, rev: Number.MAX_SAFE_INTEGER },
      outputs: Array.from({ length: 50 }, () => id),
      takeOver: Array.from({ length: 50 }, () => id),
      slide: {
        kind: 'bible',
        text: worst.repeat(PUBLIC_SLIDE_LIMITS.text),
        verses: Array.from({ length: PUBLIC_SLIDE_LIMITS.segments }, () => ({ n: 999, t: worst.repeat(PUBLIC_SLIDE_LIMITS.text / PUBLIC_SLIDE_LIMITS.segments) })),
        image: 'a'.repeat(64),
        credits: worst.repeat(PUBLIC_SLIDE_LIMITS.credits),
        themeId: id,
        overlay: worst.repeat(OVERLAY_LIMITS.content),
        ...fitShownTranslations({ translations: half, overlayTranslations: half }),
      },
      canvas: {
        slide: {
          kind: 'bible',
          text: worst.repeat(PUBLIC_SLIDE_LIMITS.text),
          verses: Array.from({ length: PUBLIC_SLIDE_LIMITS.segments }, () => ({ n: 999, t: worst.repeat(PUBLIC_SLIDE_LIMITS.text / PUBLIC_SLIDE_LIMITS.segments) })),
          image: 'a'.repeat(64),
          credits: worst.repeat(PUBLIC_SLIDE_LIMITS.credits),
          video: { hash: 'c'.repeat(64), type: 'video/quicktime', codec: 'hevc', playing: true, position: 86_399.123456789, at: Number.MAX_SAFE_INTEGER },
          custom: page,
        },
        themeId: id,
        overlay: page,
      },
      audio: { itemId: id, playing: true, position: 86_399.123456789, duration: 86_399.123456789, fading: true },
      video: { itemId: id, playing: true, position: 86_399.123456789, duration: 86_399.123456789 },
      codes: Array.from({ length: 8 }, () => 'f'.repeat(32)),
      digits: Array.from({ length: 8 }, () => '123456'),
    };
    const message = { type: 'own', state };
    expect(liveClientMessageSchema.safeParse(message).data).toMatchObject({ state: { slide: { translations: [{ lang: 'uk' }], overlayTranslations: [{ lang: 'uk' }] } } });
    expect(JSON.stringify(message).length).toBeLessThanOrEqual(LIVE_MESSAGE_MAX);
  });

  it('cuts a slide to what a report may carry, so a long song part or long verses never block a report', () => {
    const long = toPublicSlide({ kind: 'song', text: 'a'.repeat(9000), verses: null, image: null, credits: 'c'.repeat(900) }, CLASSIC);
    expect(long.text).toHaveLength(PUBLIC_SLIDE_LIMITS.text);
    expect(long.credits).toHaveLength(PUBLIC_SLIDE_LIMITS.credits);
    const verses = toPublicSlide(
      { kind: 'bible', text: '', verses: [{ n: 1, t: 'v'.repeat(4000) }, { n: 2, t: 'w'.repeat(4000) }, { n: 3, t: 'x' }], image: null, credits: null },
      CLASSIC,
    );
    expect(verses.verses!.map((v) => [v.n, v.t.length])).toEqual([
      [1, 4000],
      [2, 1000],
    ]);
    const message = { type: 'own', state: { sessionId: 'S', presentationId: 'P', presentationName: '', deviceName: '', remote: false, pointer: { itemId: null, partIndex: 0, black: false, rev: 0 }, slide: verses } };
    expect(liveClientMessageSchema.safeParse(message).success).toBe(true);
  });

  it('cuts a canvas slide to what a report may carry, as the public slide', () => {
    const canvas = toCanvas({ kind: 'song', text: 'a'.repeat(9000), verses: null, image: null, credits: null }, CLASSIC, null);

    expect(canvas.slide!.text).toHaveLength(PUBLIC_SLIDE_LIMITS.text);
  });

  it('keeps the overlay of a canvas with nothing selected, its page with its pictures', () => {
    const overlay = pageOf(1, 'Välkommen');

    const canvas = toCanvas(null, CLASSIC, overlay);

    expect(canvas).toEqual({ slide: null, themeId: 'classic', overlay });
  });

  it('drops an overlay with nothing on its page from the canvas', () => {
    const canvas = toCanvas({ kind: 'song', text: 'A', verses: null, image: null, credits: null }, CLASSIC, pageOf(0, ''));

    expect(canvas.overlay).toBeNull();
  });

  it('cuts a page too long for a report, dropping the elements drawn last', () => {
    const canvas = toCanvas({ kind: 'song', text: '', verses: null, image: null, credits: null, custom: pageOf(100, 'a'.repeat(2000)) }, CLASSIC, null);

    const custom = canvas.slide!.custom!;
    expect([JSON.stringify(custom).length <= CANVAS_PAGE_MAX, custom.elements.length < 100, custom.elements[0]?.id]).toEqual([true, true, 't0']);
  });

  it('draws an older owner\'s public slide on a screen, without the overlay', () => {
    const canvas = canvasOfPublicSlide({ kind: 'song', text: 'A', verses: null, image: null, credits: 'C', themeId: 'dark', overlay: 'Ö' });

    expect(canvas).toEqual({ slide: { kind: 'song', text: 'A', verses: null, image: null, credits: 'C' }, themeId: 'dark', overlay: null });
  });

  it('sends a built-in theme by its id only', () => {
    const slide = toPublicSlide({ kind: 'song', text: 'A', verses: null, image: null, credits: null }, CLASSIC);

    expect([slide.themeId, 'theme' in slide]).toEqual(['classic', false]);
  });

  it('sends an own theme with its definition, which a screen draws in', () => {
    const own = { id: 'own-1', definition: { ...CLASSIC.definition, media: { ...CLASSIC.definition.media, color: '#123456' } } };

    const canvas = toCanvas({ kind: 'song', text: 'A', verses: null, image: null, credits: null }, own, null);

    expect(themeOfReport(canvas)).toMatchObject({ id: 'own-1', definition: own.definition });
  });

  it('draws a report of an unknown theme with no definition in the dark theme', () => {
    expect(themeOfReport({ themeId: 'gone' }).id).toBe('classic');
  });
});

describe("a slide's translations (LIVE-R81)", () => {
  const slide: PublicSlide = { kind: 'song', text: 'Lyktorna tänds', verses: null, image: null, credits: null, themeId: 'dark', overlay: null };
  const long = (lang: string, n: number) => ({ lang, text: 'я'.repeat(n) });

  it('come through in a language this version does not know too', () => {
    const translations = [{ lang: 'xx', text: 'Lanterns' }];

    expect(publicSlideSchema.parse({ ...slide, translations }).translations).toEqual(translations);
  });

  it.each([
    ['no list', 'Ліхтарі'],
    ['null', null],
    ['a text missing', [{ lang: 'uk' }]],
    ['an empty text', [{ lang: 'uk', text: '' }]],
    ['a text over the most a slide holds', [long('uk', PUBLIC_SLIDE_LIMITS.text + 1)]],
    ['more together than there is room for', [long('uk', 5000), long('am', 5000), long('en', 5000)]],
    ['one bad among good', [{ lang: 'uk', text: 'Ліхтарі' }, 7]],
  ])('are left out when they are wrong, %s, and the slide is as without them', (_what, translations) => {
    expect(publicSlideSchema.parse({ ...slide, translations })).toEqual(slide);
  });

  it('are sent whole, the last in the list left out first where there is no room', () => {
    const list = [long('uk', 5000), long('am', 5000), long('en', 5000), { lang: 'de', text: 'Laternen' }];

    expect(fitTranslations(list)).toEqual(list.slice(0, 2));
  });

  it('are all sent where they have room', () => {
    const list = ['uk', 'am', 'en', 'de', 'fr'].map((lang) => long(lang, 300));

    expect(fitTranslations(list)).toEqual(list);
  });

  it("and the overlay's come through, with the lines that are in the original (LIVE-R85)", () => {
    const sent = { ...slide, translations: [{ lang: 'uk', text: 'Ліхтарі\nHej', originalLines: [1] }], overlayTranslations: [] };

    expect(publicSlideSchema.parse(sent)).toEqual(sent);
  });

  it.each([
    ['lines that are no list', { originalLines: 1 }],
    ['a line that is no number', { originalLines: ['1'] }],
    ['a line before the first', { originalLines: [-1] }],
    ['too long a text', { text: 'я'.repeat(PUBLIC_SLIDE_LIMITS.text + 1) }],
    ['more lines than there is room for', { originalLines: Array.from({ length: 5000 }, (_, i) => i) }],
  ])("leave out only the overlay's where those are wrong, %s (LIVE-R85)", (_what, over) => {
    const translations = [{ lang: 'uk', text: 'Ліхтарі' }];

    const read = publicSlideSchema.parse({ ...slide, translations, overlayTranslations: [{ lang: 'uk', text: 'Кава', ...over }] });

    expect(read).toEqual({ ...slide, translations });
  });

  it("have room before the overlay's, which take what is left and are told of though none is (LIVE-R85)", () => {
    const list = [long('uk', 5000), long('am', 5000)];

    const fitted = fitShownTranslations({ translations: list, overlayTranslations: [long('uk', 3000), long('am', 10)] });

    expect([fitted.translations, fitted.overlayTranslations]).toEqual([list, []]);
  });

  it("say nothing of an overlay's that are not known (LIVE-R85)", () => {
    expect(fitShownTranslations({ translations: [] })).toEqual({});
  });

  it('are in no canvas, which the projector and the screens draw', () => {
    const shown = { kind: 'song' as const, text: 'Lyktorna tänds', verses: null, image: null, credits: null };

    const canvas = toCanvas({ ...shown, translations: [{ lang: 'uk', text: 'Ліхтарі' }] } as typeof shown, CLASSIC, null);
    const fromPublic = canvasOfPublicSlide({ ...slide, translations: [{ lang: 'uk', text: 'Ліхтарі' }], overlayTranslations: [{ lang: 'uk', text: 'Кава' }] });

    expect([canvas, fromPublic]).toEqual([toCanvas(shown, CLASSIC, null), canvasOfPublicSlide(slide)]);
  });
});
