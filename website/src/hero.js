// The front page's pictures, each the app's own from `pnpm screenshots` (apps/desktop/e2e/website.spec.ts), in the
// visitor's light or dark. The hero: one service on three devices at once, the big screen, the computer that presents
// and the phone that controls (Lars, 2026-12-19: what the program does, seen in a second). Under it, a computer's
// pictures of four pages (`data-shot`), each once.
const pictures = import.meta.glob(
  [
    './screenshots/screen_*.webp',
    './screenshots/presentation-live_*_desktop.webp',
    './screenshots/control_*_mobile.webp',
    './screenshots/{presentation,add-song,event,print}_*_desktop.webp',
  ],
  { eager: true, query: '?url', import: 'default' },
);

const lang = location.pathname.startsWith('/sv') ? 'sv' : 'en';
const dark = window.matchMedia('(prefers-color-scheme: dark)');

/** Each picture in the visitor's light or dark; the big screen has none. */
function show() {
  const theme = dark.matches ? 'dark' : 'light';
  const hero = {
    laptop: `presentation-live_${lang}_${theme}_desktop`,
    phone: `control_${lang}_${theme}_mobile`,
    screen: `screen_${lang}`,
  };
  for (const img of document.querySelectorAll('[data-hero], [data-shot]')) {
    const name = img.dataset.hero ? hero[img.dataset.hero] : `${img.dataset.shot}_${lang}_${theme}_desktop`;
    const url = pictures[`./screenshots/${name}.webp`];
    if (url && img.getAttribute('src') !== url) img.src = url;
  }
}

show();
dark.addEventListener('change', show);
