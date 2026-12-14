// A random walk's steps: what a page offers to click, type into or pick, found on the page as it is, and each step
// written down by what it acted on (its role, its name and which of the same it was), so a saved walk runs again.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { Random } from './random.ts';

export type Step =
  | { do: 'click' | 'fill' | 'select'; role: string; name: string; nth: number; text?: string; option?: number }
  | { do: 'key'; key: string }
  | { do: 'scroll'; dy: number }
  | { do: 'back' | 'reload' | 'offline' | 'online' };

/** Something on the page to act on, as `collect` finds it. */
interface Target {
  at: number;
  kind: 'click' | 'fill' | 'select';
  role: string;
  name: string;
  nth: number;
  options: number;
}

/**
 * Steps that leave the walk with nothing (signing out, deleting the church) or leave the app (printing, a download, an
 * export), by their UI texts' keys, in Swedish and English as a walk may switch the language; external links are
 * left out by their address.
 */
const DESTRUCTIVE_KEYS = ['auth.signOut', 'adminSessions.everywhere', 'org.delete', 'material.download', 'library.download', 'displays.download', 'orgExport.title', 'orgExport.start', 'print.action', 'print.title'];
const I18N = readFileSync(new URL('../../../web/src/i18n.ts', import.meta.url), 'utf8');
const DESTRUCTIVE = DESTRUCTIVE_KEYS.flatMap((key) => [...I18N.matchAll(new RegExp(`^ {2}'${key.replace('.', '\\.')}': '([^']+)'`, 'gm'))].map((m) => `^${m[1]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)).join('|');

/** What a person can act on: links, buttons and their roles, fields, and labels of a control. */
const INTERACTIVE = [
  'a[href]',
  'button',
  'select',
  'textarea',
  'input:not([type=hidden]):not([type=file])',
  '[contenteditable=""]',
  '[contenteditable=true]',
  'summary',
  'label',
  ...['button', 'link', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'option', 'tab', 'switch', 'checkbox', 'radio', 'combobox', 'row', 'treeitem'].map((r) => `[role=${r}]`),
].join(',');

/**
 * Finds the targets in view that a click would reach (nothing above them), marks each with `data-walk`, and names them
 * as a person reads them. Runs in the page.
 */
function collect({ selector, skip }: { selector: string; skip: string }): Target[] {
  const deny = new RegExp(skip, 'i');
  for (const old of document.querySelectorAll('[data-walk]')) old.removeAttribute('data-walk');
  const label = (el: HTMLElement) =>
    (
      el.getAttribute('aria-label') ||
      (el.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .map((id) => (id ? (document.getElementById(id)?.textContent ?? '') : ''))
        .join(' ')
        .trim() ||
      ((el as HTMLInputElement).labels?.[0]?.textContent ?? '') ||
      el.innerText ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('data-testid') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  const roleOf = (el: HTMLElement) => {
    const role = el.getAttribute('role');
    if (role) return role;
    if (el instanceof HTMLAnchorElement) return 'link';
    if (el instanceof HTMLInputElement) return `input:${el.type}`;
    return el.isContentEditable ? 'editable' : el.tagName.toLowerCase();
  };
  const kindOf = (el: HTMLElement): Target['kind'] => {
    if (el instanceof HTMLSelectElement) return 'select';
    if (el instanceof HTMLTextAreaElement || el.isContentEditable) return 'fill';
    if (el instanceof HTMLInputElement && /^(text|search|email|url|tel|number|password)$/.test(el.type)) return 'fill';
    return 'click';
  };
  const leaves = (a: HTMLAnchorElement) => a.target === '_blank' || a.hasAttribute('download') || !/^https?:$/.test(a.protocol) || a.origin !== location.origin;
  const seen = new Map<string, number>();
  const out: Target[] = [];
  for (const node of document.querySelectorAll(selector)) {
    const el = node as HTMLElement;
    if (el instanceof HTMLLabelElement && !el.control) continue;
    if (el.closest('[inert],[aria-hidden=true]') || el.matches(':disabled,[aria-disabled=true]')) continue;
    if (el instanceof HTMLAnchorElement && leaves(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(el === hit || el.contains(hit) || (el instanceof HTMLLabelElement && el.control === hit))) continue;
    const name = label(el);
    if (deny.test(name)) continue;
    const role = roleOf(el);
    const key = `${role}|${name}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    el.setAttribute('data-walk', String(out.length));
    out.push({ at: out.length, kind: kindOf(el), role, name, nth, options: el instanceof HTMLSelectElement ? el.options.length : 0 });
  }
  return out;
}

async function targets(page: Page): Promise<Target[]> {
  return page.evaluate(collect, { selector: INTERACTIVE, skip: DESTRUCTIVE });
}

/** Texts as people write them: short, with emoji, very long, blank, another script, markup and placeholders. */
const TEXTS = [
  'Söndag',
  'Psalm 23',
  'Lovsång 🙏🏽🎶',
  '👨‍👩‍👧‍👦',
  '',
  '   ',
  'Härlig är jorden. '.repeat(150),
  'x'.repeat(5000),
  'Rad ett\nRad två\n\nRad fyra',
  'שלום עליכם',
  '<b>fet</b> & {n} %s {{x}}',
  '2026-02-30',
  '-1',
];

/**
 * A new step, chosen from what the page offers now. `offline`: never back or a reload, as a second computer loads its
 * page from the host, and without it the app answers a load with a system dialog (Servern svarar inte) out of the
 * walk's reach, the page left on Chromium's error page.
 */
export async function chooseStep(page: Page, rnd: Random, offline = false): Promise<Step> {
  const found = await targets(page);
  const fields = found.filter((t) => t.kind === 'fill');
  const selects = found.filter((t) => t.kind === 'select' && t.options > 0);
  const kind = rnd.weighted([
    ['click', found.length ? 60 : 0],
    ['fill', fields.length ? 14 : 0],
    ['select', selects.length ? 4 : 0],
    ['key', 8],
    ['scroll', 6],
    ['back', offline ? 0 : 4],
    ['reload', offline ? 0 : 2],
  ] as const);
  if (kind === 'click' || kind === 'fill' || kind === 'select') {
    const t = rnd.pick(kind === 'click' ? found : kind === 'fill' ? fields : selects);
    const step: Step = { do: kind, role: t.role, name: t.name, nth: t.nth };
    if (kind === 'fill') step.text = rnd.pick(TEXTS);
    if (kind === 'select') step.option = rnd.int(t.options);
    return step;
  }
  if (kind === 'key') return { do: 'key', key: rnd.weighted([['Escape', 6], ['Enter', 2], ['Tab', 2]] as const) };
  if (kind === 'scroll') return { do: 'scroll', dy: rnd.pick([-600, -300, 300, 600, 1200]) };
  return { do: kind };
}

/**
 * Does a step. A target that is not there (a replayed walk whose page differs) or a click the page did not take is a
 * missed step, not a finding: `false`.
 */
export async function doStep(page: Page, step: Step): Promise<boolean> {
  switch (step.do) {
    case 'key':
      await page.keyboard.press(step.key);
      return true;
    case 'scroll':
      // The window's own size: an Electron window has no viewport of Playwright's unless one was set (the phone start).
      await page.mouse.move(...(await page.evaluate(() => [innerWidth / 2, innerHeight / 2] as [number, number])));
      await page.mouse.wheel(0, step.dy);
      return true;
    case 'back':
      await page.goBack({ timeout: 5_000 }).catch(() => null);
      return true;
    case 'reload':
      await page.reload({ timeout: 15_000 });
      return true;
    case 'offline':
    case 'online':
      return true; // the spec does these, as they need the app, not the page
  }
  const found = (await targets(page)).filter((t) => t.role === step.role && t.name === step.name);
  if (!found.length) return false;
  const target = page.locator(`[data-walk="${found[Math.min(step.nth, found.length - 1)]!.at}"]`);
  try {
    if (step.do === 'click') await target.click({ timeout: 2_000 });
    else if (step.do === 'fill') await target.fill(step.text ?? '', { timeout: 2_000 });
    else await target.selectOption({ index: step.option ?? 0 }, { timeout: 2_000 });
    return true;
  } catch {
    return false;
  }
}

/** A step as a line of the report, in Swedish as the app's texts. */
export function describeStep(step: Step): string {
  const quoted = (s: string) => `"${s.length > 40 ? `${s.slice(0, 40)}… (${s.length} tecken)` : s}"`.replace(/\n/g, '⏎');
  switch (step.do) {
    case 'click':
      return `klicka på ${step.role} ${quoted(step.name)}${step.nth ? ` (nr ${step.nth + 1})` : ''}`;
    case 'fill':
      return `skriv ${quoted(step.text ?? '')} i ${step.role} ${quoted(step.name)}`;
    case 'select':
      return `välj alternativ ${(step.option ?? 0) + 1} i ${quoted(step.name)}`;
    case 'key':
      return `tryck ${step.key}`;
    case 'scroll':
      return `scrolla ${step.dy > 0 ? 'ned' : 'upp'} ${Math.abs(step.dy)} px`;
    case 'back':
      return 'gå bakåt';
    case 'reload':
      return 'ladda om sidan';
    case 'offline':
      return 'nätverket bort';
    case 'online':
      return 'nätverket tillbaka';
  }
}
