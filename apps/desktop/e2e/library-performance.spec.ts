// How quickly a library answers when it is long (docs/performance.md, "The libraries"): Sånger with 3 000 songs, as
// ui/Library.tsx draws Bilder, Videor, Ljud, Bildspel and Överlägg too. Opened, searched, Välj on and off, scrolled to
// its end, and a song changed on another device.
import { test, type Page } from '@playwright/test';
import { type Desktop, launch } from './apps.ts';
import { openAdmin, setUpHost } from './flows.ts';
import { measuredTwice, middles, pageHelpers, push, timed, waitFor } from './timing.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const SONGS = 3000;
const words = ['Herre', 'Jesus', 'nåd', 'ljus', 'frid', 'himmel', 'kärlek', 'tro', 'hopp', 'sång', 'jord', 'Gud', 'helig', 'stjärna', 'morgon', 'kväll', 'väg', 'hjärta', 'evig', 'glädje'];
const word = (i: number, k: number) => words[(i * 7 + k * 13 + k * k * 3) % words.length]!;

const ROW = '[data-testid="songs-row"]';
const COUNT = `${SONGS} sånger`;
/** The whole library on the page: a row drawn and its count under it. */
const SHOWN = `!!document.querySelector('${ROW}') && gpText('${COUNT}')`;
/** Scrolls the box the list scrolls in to its end. */
const TO_END = `() => { let s = document.querySelector('${ROW}').parentElement; while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; (s ?? document.scrollingElement).scrollTop = 1e9; }`;

/** The ms from a song renamed on another device until its new name shows; a name first in the order, always drawn. */
async function changed(page: Page, name: string): Promise<number> {
  await page.waitForTimeout(700); // the server's poke window (500 ms) passes, so the change is announced at once
  await page.evaluate((n) => window.gpArm(() => window.gpText(n)), name);
  await page.evaluate(() => (window.gpStart = performance.now()));
  await push(page, [{ name: 'updateSong', args: { id: 'song-5', name } }], `other-${Date.now()}`);
  return Math.round(await page.evaluate(async () => (await window.gpDone) - window.gpStart));
}

/** Each flow's runs, the page opened afresh from Teman before each. */
async function measure(page: Page, runs: number): Promise<Record<string, number>> {
  const times: Record<string, number[]> = {};
  const add = (k: string, v: number) => (times[k] = [...(times[k] ?? []), v]);
  for (let i = 0; i < runs; i++) {
    await openAdmin(page, 'Teman');
    await waitFor(page, `!document.querySelector('${ROW}')`);
    add('opened', await timed(page, `gpGo(() => ${SHOWN}, () => gpClick('Sånger'))`));
    add('search', await timed(page, `gpGo(() => !gpText('${COUNT}') && !!document.querySelector('${ROW}'), () => gpType('1234'))`));
    add('search emptied', await timed(page, `gpGo(() => ${SHOWN}, () => gpType(''))`));
    add('Välj', await timed(page, `gpGo(() => !!document.querySelector('${ROW} [role="checkbox"]'), () => gpClick('Välj'))`));
    add('Klar', await timed(page, `gpGo(() => !document.querySelector('${ROW} [role="checkbox"]'), () => gpClick('Klar'))`));
    add('a change synced', await changed(page, `Aaa ändrad ${i}`));
    // Every row drawn once the list is scrolled to its end, in one go: the rows the room under it stood for.
    add('scrolled to the end', await timed(page, `gpGo(() => document.querySelectorAll('${ROW}').length === ${SONGS}, ${TO_END})`));
    add('a change synced, all drawn', await changed(page, `Aaa ändrad igen ${i}`));
  }
  return middles(times);
}

/** About 2-4 times what was measured on 2026-12-09 (docs/performance.md), normal / CPU 4× slower. */
const LIMITS: Record<string, [number, number]> = {
  opened: [100, 200],
  search: [100, 150],
  'search emptied': [50, 100],
  Välj: [50, 100],
  Klar: [50, 100],
  'scrolled to the end': [600, 2000],
  'a change synced': [150, 200],
  // Every row drawn, each drawn again: as before the list grew (docs/performance.md).
  'a change synced, all drawn': [300, 1000],
};

test('Sånger with 3 000 songs: opened, searched, Välj on and off, scrolled and changed, measured', async () => {
  test.setTimeout(600_000);
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  await page.addInitScript(pageHelpers);
  await page.evaluate(pageHelpers);
  const songs: { name: string; args: unknown }[] = [];
  for (let i = 0; i < SONGS; i++) {
    songs.push({ name: 'createSong', args: { id: `song-${i}`, name: `${word(i, 0)} ${word(i, 1)} ${i}`, author: `Författare ${i % 97}` } });
    songs.push({ name: 'addSongPart', args: { id: `song-${i}-1`, songId: `song-${i}`, labelText: 'Verse 1', content: `${word(i, 2)} och ${word(i, 3)}` } });
  }
  await push(page, songs, `seed-${Date.now()}`);
  await openAdmin(page, 'Sånger');
  await waitFor(page, `gpText('${COUNT}')`, 300_000);
  const { normal, slow } = await measuredTwice(page, 'Sånger with 3 000 songs', LIMITS, () => measure(page, 3));
  test.info().annotations.push({ type: 'measured', description: JSON.stringify({ normal, slow }) });
});
