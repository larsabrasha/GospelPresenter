// The churches a random walk starts from (docs/robustness-testing.md, "A random walk through the UI"): empty, a full
// one, a full one at a phone's width or dark, and a second computer of a full one that goes offline for a while.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, type Page } from '@playwright/test';
import { PROTOCOL_VERSION, SCHEMA_VERSION } from '@gp/core';
import { launch, type Desktop } from '../apps.ts';
import { pair, setUpHost } from '../flows.ts';

export const STARTS = ['empty', 'full', 'phone', 'dark', 'offline'] as const;
export type Start = (typeof STARTS)[number];

export interface Church {
  /** The window the walk clicks in: the host's, or the second computer's for `offline`. */
  page: Page;
  /** Where that window's app is served, for a step that left it. */
  base: string;
  /** Every app started, the host first, closed at the end. */
  apps: Desktop[];
  /** The host's server data, whose databases the walk checks. */
  serverDir: string;
}

/** Starts the apps of a church and leaves the walker's window on its start page. */
export async function startChurch(start: Start): Promise<Church> {
  const host = await launch();
  const apps = [host];
  try {
    await setUpHost(host, { name: 'Anna', org: 'Lilla Kyrkan', google: null });
    if (start !== 'empty') await fill(host.page);
    let walker = host;
    if (start === 'offline') {
      walker = await launch({ server: host.base });
      apps.push(walker);
      await answerDialogs(walker);
      await pair(host.page, walker.page, 'Andra datorn');
      await expect(walker.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 15_000 });
    }
    const page = walker.page;
    if (start === 'phone') await page.setViewportSize({ width: 390, height: 844 });
    if (start === 'dark') await page.evaluate(() => localStorage.setItem('theme', 'dark'));
    await page.goto(walker.base);
    await expect(page.getByTestId('me')).toBeVisible({ timeout: 15_000 });
    return { page, base: walker.base, apps, serverDir: join(host.dataDir, 'server') };
  } catch (e) {
    await Promise.all(apps.map((a) => a.app.close().catch(() => {})));
    throw e;
  }
}

/**
 * Takes the host away from the second computer, or brings it back on the same port with the same data, as
 * milestone1.spec.ts does. Not Chromium's offline, which the hosts' own requests pass by.
 */
export async function setOffline(church: Church, offline: boolean) {
  const host = church.apps[0]!;
  if (offline) {
    await host.app.close();
    return;
  }
  church.apps[0] = await launch({ port: host.port, dataDir: host.dataDir });
  await church.apps[0].page.getByTestId('status').waitFor({ timeout: 15_000 });
}

type Answers = { gpDialogs?: string[]; gpAnswer?: (response: number) => void };

/**
 * The second computer loads its page from the host: a load without it fails, and the app asks in a system dialog
 * (Servern svarar inte: Försök igen, or Använd den här datorn), which a hidden window's walk cannot reach. Here the
 * dialog waits for `tryAgain` instead.
 */
async function answerDialogs(walker: Desktop) {
  await walker.app.evaluate(({ dialog }) => {
    const g = globalThis as Answers;
    g.gpDialogs = [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const options = args.find((a): a is { message: string } => typeof a === 'object' && a !== null && 'message' in a);
      g.gpDialogs!.push(options?.message ?? '');
      return new Promise((resolve) => (g.gpAnswer = (response) => resolve({ response, checkboxChecked: false })));
    }) as typeof dialog.showMessageBox;
  });
}

/** The dialogs the second computer has asked in since the last call, by their message. */
export async function dialogsAsked(church: Church): Promise<string[]> {
  return (await church.apps[1]?.app.evaluate(() => (globalThis as Answers).gpDialogs?.splice(0))) ?? [];
}

/** Försök igen in the dialog, when one is open, as one would once the host is back; then the page has loaded. */
export async function tryAgain(church: Church) {
  await church.apps[1]?.app.evaluate(() => (globalThis as Answers).gpAnswer?.(0));
  await church.page.waitForURL((url) => url.href.startsWith(church.base), { timeout: 15_000 });
}

/** Rows that point at a row that is gone, in every church database of the host's server (as the fuzz tests check). */
export function brokenReferences(serverDir: string): string[] {
  const broken: string[] = [];
  for (const file of readdirSync(serverDir).filter((f) => /^org-.+\.sqlite$/.test(f))) {
    const db = new DatabaseSync(join(serverDir, file), { readOnly: true });
    try {
      for (const row of db.prepare('PRAGMA foreign_key_check').all()) broken.push(`${file}: ${JSON.stringify(row)}`);
    } finally {
      db.close();
    }
  }
  return broken;
}

const HYMNS = ['Härlig är jorden', 'Blott en dag', 'Tryggare kan ingen vara', 'O store Gud', 'Bred dina vida vingar', 'Den blomstertid nu kommer', 'Var hälsad, sköna morgonstund', 'Gud är trofast'];
const LINES = ['Herre, du är nära', 'ljuset bryter fram', 'frid i våra hjärtan', 'sjung om nåden', 'evig är din kärlek', 'hela jorden jublar'];

/** A day this many days from today, `YYYY-MM-DD`. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('sv-SE');
}

/**
 * A church in use: 40 songs of four parts, three labels, presentations a week apart from two months back to a month
 * ahead with four songs each, two without a date, events without a presentation, a room, a calendar and three
 * overlays. Pushed into the host's server as another device would, then pulled by its window.
 */
async function fill(page: Page) {
  const at = Date.now();
  const m: { name: string; v: number; args: unknown }[] = [];
  const add = (name: string, args: unknown) => m.push({ name, v: 1, args });
  for (const [text, color] of [['Lovsång', '#0ea5e9'], ['Jul', '#dc2626'], ['Barn', '#16a34a']] as const) add('createLabel', { text, color });
  for (let i = 0; i < 40; i++) {
    const id = `walk-s${i}`;
    add('createSong', { id, name: `${HYMNS[i % HYMNS.length]}${i < HYMNS.length ? '' : ` ${i}`}`, author: i % 3 ? `Författare ${i % 7}` : null });
    for (let k = 0; k < 4; k++) add('addSongPart', { id: `${id}-${k}`, songId: id, labelText: k === 3 ? 'Chorus' : `Verse ${k + 1}`, content: [0, 1, 2, 3].map((l) => LINES[(i + k + l) % LINES.length]).join('\n') });
  }
  for (let p = 0; p < 14; p++) {
    const id = `walk-p${p}`;
    const dated = p < 12;
    add('createPresentation', { id, name: dated ? (p % 4 ? 'Söndagsgudstjänst' : 'Familjegudstjänst') : `Konsert ${p}`, ...(dated ? { eventDate: day(7 * (p - 8)), time: '11:00' } : {}) });
    for (let k = 0; k < 4; k++) add('addSongToPresentation', { itemId: `${id}-i${k}`, presentationId: id, songId: `walk-s${(p * 3 + k) % 40}` });
  }
  for (let e = 0; e < 6; e++) add('createEvent', { id: `walk-e${e}`, title: e % 2 ? 'Bönekväll' : 'Körövning', date: day(3 * e - 6), time: '19:00', at });
  add('addEventField', { id: 'walk-f0', eventId: 'walk-e0', name: 'Ansvarig' });
  add('createRoom', { id: 'walk-r0', name: 'Kyrksalen', at });
  add('createCalendar', { id: 'walk-c0', name: 'Ungdom', color: 4, at });
  for (const [i, title] of ['Välkommen', 'Kollekt', 'Fika'].entries()) add('createOverlay', { id: `walk-o${i}`, title, at });
  await page.evaluate(
    async ({ mutations, protocol, schemaVersion }) => {
      const session = JSON.parse(localStorage.getItem('gp.session')!) as { token: string };
      const device = JSON.parse(localStorage.getItem('gp.device') ?? 'null') as string | null;
      const res = await fetch('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}`, ...(device ? { 'x-gp-device': device } : {}) },
        body: JSON.stringify({ protocol, schemaVersion, clientId: `walk-seed-${Date.now()}`, mutations: mutations.map((x, i) => ({ id: i + 1, ...x })) }),
      });
      if (!res.ok) throw new Error(`push ${res.status}: ${await res.text()}`);
      const body = (await res.json()) as { results?: { error?: unknown }[] };
      const refused = (body.results ?? []).filter((r) => r.error);
      if (refused.length) throw new Error(`the seed was refused: ${JSON.stringify(refused.slice(0, 3))}`);
    },
    { mutations: m, protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION },
  );
  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('Sparat på den här datorn', { timeout: 15_000 });
}
