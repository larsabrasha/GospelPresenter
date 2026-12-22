// The front page's pictures, each the app's own from `pnpm screenshots` (apps/desktop/e2e/website.spec.ts), in the
// visitor's light or dark. The hero: one service on three devices at once, the big screen, the computer that presents
// and the phone that controls (Lars, 2026-12-19: what the program does, seen in a second), in three frames, the song's
// first three slides: the phone taps, and a moment later the computer and the big screen show the next. A cut, not a
// fade, as the app cuts between slides; still where motion is reduced. Under it, a computer's pictures of four pages
// (`data-shot`), and a phone's in a phone's frame (`data-phone`).
const pictures = import.meta.glob(
  [
    './screenshots/screen*_*.webp',
    './screenshots/presentation-live*_desktop.webp',
    './screenshots/control*_mobile.webp',
    './screenshots/{presentation,reading,add-song,event,print}_*_desktop.webp',
    './screenshots/{reading,offline}_*_mobile.webp',
  ],
  { eager: true, query: '?url', import: 'default' },
);
// Smaller copies of the same pictures, made by the build (vite-imagetools), for a srcset: a computer's picture is
// shown at most about 580 px wide and a phone's about 175, while the files are twice the 1440 and 390 they were taken
// at. The browser picks by each <img>'s sizes; the original stays as the largest. The big screen's has none: shown up
// to about 940 px, its 1600 suits a sharp screen as it is.
const smaller = {
  ...import.meta.glob(
    ['./screenshots/presentation-live*_desktop.webp', './screenshots/{presentation,reading,add-song,event,print}_*_desktop.webp'],
    { eager: true, query: '?w=480;720;1080;1440&format=webp&as=srcset', import: 'default' },
  ),
  ...import.meta.glob(['./screenshots/control*_mobile.webp', './screenshots/{reading,offline}_*_mobile.webp'], {
    eager: true,
    query: '?w=195;390&format=webp&as=srcset',
    import: 'default',
  }),
};
/** A file's own width, the last in its srcset: a computer's taken at 1440, a phone's at 390, twice the pixels. */
const fullWidth = (name) => (name.endsWith('_mobile') ? 780 : 2880);

const lang = location.pathname.startsWith('/sv') ? 'sv' : 'en';
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

/** A frame's picture: the first has the view's own name, the others `-2` and `-3` after it. */
const framed = (view, frame) => (frame === 1 ? view : `${view}-${frame}`);

/** Each picture in the visitor's light or dark; the big screen has none. */
function show() {
  const theme = dark.matches ? 'dark' : 'light';
  for (const img of document.querySelectorAll('[data-hero], [data-shot], [data-phone]')) {
    const frame = Number(img.dataset.frame ?? 1);
    const name =
      {
        laptop: `${framed('presentation-live', frame)}_${lang}_${theme}_desktop`,
        phone: `${framed('control', frame)}_${lang}_${theme}_mobile`,
        screen: `${framed('screen', frame)}_${lang}`,
      }[img.dataset.hero] ??
      (img.dataset.phone ? `${img.dataset.phone}_${lang}_${theme}_mobile` : `${img.dataset.shot}_${lang}_${theme}_desktop`);
    const url = pictures[`./screenshots/${name}.webp`];
    if (!url || img.getAttribute('src') === url) continue;
    const copies = smaller[`./screenshots/${name}.webp`];
    if (copies) img.srcset = `${copies}, ${url} ${fullWidth(name)}w`;
    img.src = url;
  }
}

/** Shows this frame on one device. */
function cut(device, frame) {
  for (const img of document.querySelectorAll(`[data-hero="${device}"]`)) img.classList.toggle('invisible', Number(img.dataset.frame) !== frame);
}

/** Every few seconds the phone taps the next slide; the computer and the big screen follow, as live follows the tap. */
const EVERY_MS = 3200;
const FOLLOW_MS = 180;
let frame = 1;
let visible = false;
function next() {
  if (still.matches || document.hidden || !visible) return;
  frame = (frame % 3) + 1;
  cut('phone', frame);
  setTimeout(() => (cut('laptop', frame), cut('screen', frame)), FOLLOW_MS);
}

show();
dark.addEventListener('change', show);
const hero = document.querySelector('[data-hero]')?.closest('[role="img"]');
if (hero) {
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(hero);
  setInterval(next, EVERY_MS);
}
