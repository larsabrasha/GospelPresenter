import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FONT_STACKS, themeOfReport, type Css, type PublicSlide, type Theme, type WatchLanguages } from '@gp/core';
import { followStream } from '../live/watchStream.ts';
import { socketUrl } from '../server.ts';
import { language, t, texts, type Language } from '../i18n.ts';
import { creditsCss, isLight, mainCss, stageCss } from '../themes.ts';
import { BibleText } from '../ui/SlideView.tsx';
import { awaitsVerses, inOriginal, overlayReadingOf, readingOf, useShown, type PageReading, type Reading } from '../watchReading.ts';
import { getTextSize, nextTextSize, setTextSize } from '../watchTextSize.ts';
import { LanguageFoot, TextSizeButton, WatchFoot } from './WatchFoot.tsx';
import { useLanguageChoice } from './WatchLanguage.tsx';

type State = { kind: 'waiting' } | { kind: 'slide'; slide: PublicSlide; rev: number | undefined } | { kind: 'full' } | { kind: 'not-found' };

/** The tab's viewer id (LIVE-R36): 16 hex characters, kept for the tab, so a reload is counted once. */
export function viewerId(): string {
  const key = 'watch-viewer-id';
  try {
    const known = sessionStorage.getItem(key);
    if (known && /^[0-9a-f]{16}$/.test(known)) return known;
    const made = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, made);
    return made;
  } catch {
    return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
}

/** LIVE-R31: sized from the viewport, never larger than the theme's own size, times what the visitor chose with Aa. */
function fluid(size: number, min: number, times = 1): string {
  return `calc(${times} * clamp(${min}px, min(${((size / 1920) * 100 * 1.6).toFixed(3)}vw, ${((size / 1080) * 100).toFixed(3)}vh), ${size}px))`;
}

/** What the page says in the middle, read aloud when it changes: the slide's text as it is `read`, or why there is none. */
function said(state: State, read: Pick<Reading, 'text' | 'verses' | 'lines'> | null, words: Language): ReactNode {
  if (state.kind === 'waiting') return texts[words]['watch.waiting'];
  if (state.kind === 'full') return t('watch.full');
  if (state.kind === 'not-found') return t('watch.notFound');
  if (state.slide.kind === 'media' || !read) return null;
  return read.verses ? <BibleText verses={read.verses} /> : <PageText read={read} />;
}

/** A text; one in two languages (LIVE-R85) line by line, each saying its language and running its own way. */
function PageText({ read: { text, lines } }: { read: Pick<PageReading, 'text' | 'lines'> }): ReactNode {
  if (!lines) return text;
  return lines.map((line, i) => (
    <div key={i} lang={line.lang} dir={line.dir}>
      {line.sign ? <bdi dir="ltr">{line.text}</bdi> : line.text || <br />}
    </div>
  ));
}

/** The overlay's text style, outside the theme: the default text style at 40 px (PublicSlideView.razor's OverlayStyle). */
const OVERLAY: Css = { fontFamily: FONT_STACKS.tahoma, fontWeight: 400, lineHeight: 1.4, textAlign: 'center', color: 'rgba(255, 255, 255, 0.6)', textShadow: '0 1px 4px rgba(0,0,0,0.6)' };

/**
 * An overlay (spec 04 §6): its text centred near the top, 60 % white, sized like the credits. There without a text too,
 * as it is read aloud on its own (LIVE-R76): a screen reader tells of a change only in an element it already knows.
 * Over the page, or `above` the text in a place of its own. `read`: as it is read in the visitor's language (LIVE-R85).
 */
function PublicOverlay({ text, read, above }: { text: string | null; read: PageReading | null; above: boolean }) {
  return (
    <div lang={read?.lang} dir={read?.dir} aria-live="polite" aria-atomic="true" className={`${above ? 'shrink-0 pt-[4vh]' : 'absolute top-[4vh] left-0 right-0'} px-[5vw] pointer-events-none z-50 whitespace-pre-line`} data-testid="watch-overlay" style={{ ...OVERLAY, fontSize: fluid(40, 11) }}>
      {read ? <PageText read={read} /> : text}
    </div>
  );
}

/**
 * The page (spec 04 §6): a slide sent as data, as PublicSlideView.razor, or the waiting screen. The text reflows in the
 * middle and scrolls when it is taller than the screen, the foot below it; a picture is under `imageBase`, the output's
 * own API path. One element says both the slides' texts and what is waited for, and only its text changes: that is what
 * a screen reader reads aloud, once (LIVE-R76), so the church's name, the foot and the button are outside it.
 * With `languages` every text is shown in the visitor's where it is there (LIVE-R80 to R82, R84, R85), and each says which
 * language it is in and runs its own way; without them nothing here is different. `newest` is what came last: a Bible
 * slide whose verses are on their way is not shown at once, or the original would be seen for a moment.
 */
function WatchPage({ imageBase, newest, name, languages }: { imageBase: string; newest: State; name: string | undefined; languages: WatchLanguages | null }) {
  const [size, setSize] = useState(getTextSize);
  const area = useRef<HTMLDivElement>(null);
  const choice = useLanguageChoice(newest.kind === 'slide' || newest.kind === 'waiting' ? languages : null);
  const state = useShown(newest, newest.kind === 'slide' && !!languages && !!choice && awaitsVerses(newest.slide, languages, choice.lang));
  const slide = state.kind === 'slide' ? state.slide : null;
  const theme = slide && themeOfReport(slide);
  const media = slide?.kind === 'media';
  const kind = slide && slide.kind !== 'media' ? slide.kind : null;
  const reading = slide && choice && readingOf(slide, choice);
  const read = reading ?? slide;
  const words = read ? (read.verses?.map((v) => v.t).join(' ') ?? read.text) : '';
  const main = theme && kind && (choice ? towardsStart(mainCss(theme, kind)) : mainCss(theme, kind));
  const auto = choice ? 'auto' : undefined;

  // Each text from its top, however far down the one before it was read; the same one told again stays where it is.
  useLayoutEffect(() => {
    area.current!.scrollTop = 0;
  }, [words]);

  const larger = () => {
    const next = nextTextSize(size);
    setTextSize(next);
    setSize(next);
  };

  return (
    <div
      className="fixed inset-0 flex flex-col overflow-hidden p-safe"
      style={theme ? stageCss(theme, slide!.kind) : { backgroundColor: '#000' }}
      data-testid={slide ? 'watch-slide' : 'watch-waiting'}
      data-theme={theme?.id}
      dir={choice?.dir}
    >
      {/* A text made larger mostly fills the page: the overlay would cover its first line. */}
      <PublicOverlay text={slide?.overlay ?? null} read={slide && choice && overlayReadingOf(slide, choice)} above={size > 1 && !!words && !!slide?.overlay} />
      {/* "safe" keeps the top of a text taller than the screen reachable; the tabstop lets the keyboard scroll it. The languages leave it 72 px. */}
      <div ref={area} tabIndex={words ? 0 : -1} className={`flex-1 min-w-0 ${choice ? 'min-h-[72px]' : 'min-h-0'} flex flex-col items-center justify-center-safe ${media ? 'overflow-hidden' : 'overflow-y-auto'} ${slide ? '' : 'gap-3 p-8'}`} data-testid="watch-text-area">
        {state.kind === 'waiting' && (
          <>
            {/* Three pulsing dots, not a signal: that would read as a network to join (PublicWatchPage.razor). */}
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="size-2 rounded-full bg-white/30 animate-pulse" />
              <span className="size-2 rounded-full bg-white/30 animate-pulse [animation-delay:300ms]" />
              <span className="size-2 rounded-full bg-white/30 animate-pulse [animation-delay:600ms]" />
            </div>
            {name && <div dir={auto} className="max-w-full break-words text-balance text-center text-2xl font-semibold text-white">{name}</div>}
          </>
        )}
        {media && slide.image && <img className="w-full h-full object-contain select-none" src={`${imageBase}/image/${slide.image}`} alt="" data-testid="watch-image" />}
        {/* A song keeps its lines; Bible text flows (PublicSlideView.razor). On a phone lying down eight lines need all the height. */}
        <div
          aria-live="polite"
          aria-atomic="true"
          lang={reading?.lang ?? choice?.words}
          dir={reading?.dir ?? auto}
          className={main ? `w-full px-[5vw] py-[4vh] [@media(height<500px)]:py-0 break-words${read!.verses ? '' : ' whitespace-pre-wrap'}` : 'text-balance text-center text-lg text-white/75'}
          data-testid="watch-text"
          style={main ? { ...main, fontSize: fluid(Number.parseFloat(String(main.fontSize)), 18, size) } : undefined}
        >
          {said(state, read, choice?.words ?? language())}
        </div>
      </div>
      {!choice && main && (slide!.credits || words) && (
        <WatchFoot credits={slide!.credits} style={footCss(theme, kind)}>
          {words && <TextSizeButton size={size} text={main} onClick={larger} />}
        </WatchFoot>
      )}
      {/* On the waiting page too, in the same place, and under a picture: a language can be chosen whatever is shown. */}
      {choice && (
        <LanguageFoot
          choice={choice}
          dark={!main || isLight(String(main.color))}
          original={(slide && inOriginal(slide, choice)) ?? (!words || media || choice.lang === choice.original ? 'none' : 'kept')}
          slide={`${state.kind === 'slide' ? state.rev : ''}|${words}`}
          credits={reading && <bdi lang={reading.creditsLang}>{reading.credits}</bdi>}
          style={main ? towardsStart(footCss(theme, kind)) : undefined}
        >
          {main && words && <TextSizeButton size={size} text={main} words={choice.words} onClick={larger} />}
        </LanguageFoot>
      )}
    </div>
  );
}

/** A style whose text stands at the left as one that stands where its own language begins: at the right in Arabic. */
function towardsStart(css: Css): Css {
  return css.textAlign === 'left' ? { ...css, textAlign: 'start' } : css;
}

function footCss(theme: Theme, kind: 'song' | 'bible'): Css {
  const credits = creditsCss(theme, kind);
  return { ...credits, fontSize: fluid(Number.parseFloat(String(credits.fontSize)), 11) };
}

/**
 * A public output (spec 04 §6): anonymous, no database. It never shows a
 * blank page: before the first slide and while black it shows the waiting
 * screen. When the connection drops, the last slide stays (spec 04: public
 * outputs freeze, never blank) while it reconnects (`followStream`).
 */
export function Watch({ code }: { code: string }) {
  const [state, setState] = useState<State>({ kind: 'waiting' });
  const [names, setNames] = useState<{ orgName: string; outputName: string } | null>(null);
  const [languages, setLanguages] = useState<WatchLanguages | null>(null);

  useEffect(() => {
    // The page's head and colours as PublicWatchPage.razor: black under the browser's bars, and as a web app on an iPhone.
    const metas = Object.entries({
      robots: 'noindex',
      'theme-color': '#000000',
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-status-bar-style': 'black-translucent',
    }).map(([name, content]) => {
      const meta = document.createElement('meta');
      meta.name = name;
      meta.content = content;
      document.head.append(meta);
      return meta;
    });
    const roots = [document.documentElement, document.body];
    for (const el of roots) el.style.backgroundColor = '#000';
    const stop = followStream(
      `/api/watch/${encodeURIComponent(code)}/socket?v=${viewerId()}`,
      {
        event: (m) => {
          if (m.type === 'meta') {
            setNames({ orgName: m.orgName, outputName: m.outputName });
            setLanguages(m.languages ?? null);
            document.title = m.orgName || 'Gospel Presenter';
          } else if (m.type === 'slide') setState({ kind: 'slide', slide: m.slide, rev: m.rev });
          else if (m.type === 'idle') setState({ kind: 'waiting' });
          else if (m.type === 'full') setState({ kind: 'full' });
        },
        notFound: () => setState({ kind: 'not-found' }),
      },
      {
        open: (url) => new WebSocket(socketUrl(url, location.origin)), // the page's own server, as its other requests
        exists: () => fetch(`/api/watch/${encodeURIComponent(code)}/exists`).then((r) => r.status, () => null),
        later: (fn, ms) => setTimeout(fn, ms),
      },
    );
    return () => {
      stop();
      for (const meta of metas) meta.remove();
      for (const el of roots) el.style.backgroundColor = '';
    };
  }, [code]);

  return <WatchPage imageBase={`/api/watch/${encodeURIComponent(code)}`} newest={state} name={names?.orgName || names?.outputName} languages={languages} />;
}
