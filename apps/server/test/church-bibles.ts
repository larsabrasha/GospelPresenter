// A church with Bibles in several languages, for the server tests of what its guests read (LIVE-R84). The Bibles are made
// up: three psalms with as many verses as in real ones, each verse saying which it is and in whose language.
import { bibleId, bibleItemTitle, WATCH_BIBLES_SETTING, type BibleBookText } from '@gp/core';
import { storeBibleText } from '@gp/sync/client';
import { expect } from 'vitest';
import { device, setRole, tokenOf, type Device, type Harness } from './harness.ts';

/** `sv ord 51.3 …`, from 5 to 25 words long, as long in every language. */
export const verse = (lang: string, psalm: number, n: number | string) => `${lang} ${psalm}.${n} ${Array.from({ length: 5 + ((psalm * 37 + Number.parseInt(String(n), 36) * 11) % 21) }, (_, i) => `${lang}${i}`).join(' ')}.`;
const psalm = (lang: string, of: number, last: number, headings: string[] = []) => [...headings, ...Array.from({ length: last }, (_, i) => i + 1)].map((n) => verse(lang, of, n));

/** Psalms 50 to 52. `headings`: these have numbers of their own, as in Swedish Bibles; `before`: a chapter before, as in Russian. */
export function psalms(lang: string, { headings = false, before = false } = {}): BibleBookText[] {
  const two = headings ? ['a', 'b'] : [];
  const chapters = [psalm(lang, 50, 23), psalm(lang, 51, 19, two), psalm(lang, 52, 9, two)];
  return [{ code: 'PSA', verses: chapters.flatMap((texts, i) => texts.map((t, j): [number, number, string] => [50 + i - (before ? 1 : 0), j + 1, t])) }];
}

export class Church {
  private constructor(
    private h: Harness,
    readonly org: string,
    readonly admin: Device,
  ) {}

  static async open(h: Harness): Promise<Church> {
    const org = `org-${crypto.randomUUID()}`;
    await setRole(h, 'anna', org, 'admin');
    return new Church(h, org, await device(h, org, 'anna', 'admin'));
  }

  async push(...calls: [name: string, args: unknown][]) {
    for (const [name, args] of calls) await this.admin.client.mutate(name as 'createDisplay', args as never);
    await this.admin.client.sync();
    expect(this.admin.client.rejected).toEqual([]);
  }

  /** Uploads and imports a Bible; its id comes back. */
  async bible(abbreviation: string, language: string | null, books: BibleBookText[]): Promise<string> {
    const { hash, json } = await storeBibleText(this.admin.client, books);
    const res = await fetch(`${this.h.url}/api/bibles/${hash}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tokenOf(this.h, this.org, 'anna')}`, 'content-type': 'application/json' },
      body: json,
    });
    expect(res.status).toBe(204);
    await this.push(['importBible', { name: abbreviation, abbreviation, language, contentHash: hash }]);
    return bibleId(abbreviation);
  }

  /**
   * The languages the church translates to, and the Bible its guests read in, by language: the setting itself, as what an
   * Admin may choose (`setWatchBible`) is not all it may hold.
   */
  async reads(languages: string[], bibles: Record<string, string>) {
    await this.push(...languages.map((lang): [string, unknown] => ['addTranslationLanguage', { lang }]));
    await this.h.orgSql!(this.org, 'INSERT INTO org_settings (id, value) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value', WATCH_BIBLES_SETTING, JSON.stringify(bibles));
  }

  /** A presentation `P` with one Bible item, `id`, of Psalm 51's verses `from` to `to` in the Swedish Bible. */
  async passage(id: string, from: number, to: number, books: BibleBookText[], presentationId = 'P') {
    const verses = books[0]!.verses.filter(([c, v]) => c === 51 && v >= from && v <= to).map(([c, v, t]) => ({ b: 'PSA', c, v, t }));
    await this.push(['addBibleToPresentation', { itemId: id, presentationId, bibleId: bibleId('SV'), translation: 'SV', verses }]);
    return bibleItemTitle(verses);
  }

  /** The organisation's output at a code of its own. */
  async output(kind: 'public' | 'screen' = 'public') {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => 'abcdefghjkmnpqrstuvwxyz'[b % 23]).join('');
    await this.push(['createDisplay', { id: `D-${code}`, name: 'Kyrkkaffet', code, kind }]);
    return { id: `D-${code}`, code };
  }

  close() {
    this.admin.client.close();
  }
}
