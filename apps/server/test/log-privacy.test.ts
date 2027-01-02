// Nothing sensitive in the server's log (Lars, 2026-12-30; docs/cloudflare.md, "Logs"): every event is brought about
// with made-up markers in what the error says, in the addresses and in the headers, and none of them may be in a line
// the test gets: on Workers, the lines workerd writes that Miniflare hands on, which are not all of them.
import { blankPage, LEGACY_TABLES, PROTOCOL_VERSION, SCHEMA_VERSION } from '@gp/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authRoutes } from '../src/auth/index.ts';
import { fetchedAndRead, refreshEveryHour } from '../src/calendar-subscriptions.ts';
import { Accounts, migrateGlobal } from '../src/global/index.ts';
import { resendMailer } from '../src/mail.ts';
import { openedGlobal, openedOrg } from '../src/migration-log.ts';
import { nodeGlobalSql, openSqlite } from '../src/node.ts';
import { hourly } from '../src/worker-hourly.ts';
import { startFakeGoogle, TestBrowser, type FakeGoogle } from './fake-google.ts';
import { api, serverDump, setRole, startAdapter, waitFor, type AdapterName, type Harness } from './harness.ts';
import { ownState, Window } from './live-window.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const NAME = 'Markus Markörsson';
const EMAIL = 'markor@example.org';
const ADDRESS = '203.0.113.77';
const VERSE = 'Markörvers om nåd';
const TOKEN = 'gpst_markortoken';
const CODE = 'markorkod';
const USER = 'user-markor';
/** A telephone number no one has (PTS keeps these for made-up ones). */
const PHONE = '0701740605';
/** Every marker, and the parts of one a cut or an encoding could leave. */
const MARKERS = [/mark(?:ö|%C3%B6|\\u00f6|o)r/i, /Markus/, /203\.0\.113/, /7017406|1740605/];
/** What an error's text may quote: all of it at once. */
const TEXT = `"${VERSE}" ${NAME} ${EMAIL} ${ADDRESS} ${TOKEN} ${CODE} ${USER}`;

type Line = Record<string, unknown>;
const leaks = (lines: unknown[]) => lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).filter((l) => MARKERS.some((m) => m.test(l)));
const events = (lines: Line[]) => [...new Set(lines.map((l) => String(l.event)))].toSorted();

let fake: FakeGoogle;
beforeAll(async () => {
  fake = await startFakeGoogle();
});
afterAll(() => fake?.close());

describe.each(adapters)('%s adapter: the log of a server given markers', (adapterName) => {
  let h: Harness;
  const logged: Line[] = [];
  const raw: string[] = [];
  const headers = { 'user-agent': TEXT.replace(/[^ -~]/g, 'o'), 'x-forwarded-for': ADDRESS, 'cf-connecting-ip': ADDRESS };
  const seen = (match: (l: Line) => boolean) => waitFor(async () => logged.some(match), 5000);

  beforeAll(async () => {
    h = await startAdapter(adapterName, {
      log: (e) => logged.push(e),
      line: (l) => raw.push(l),
      google: { url: fake.url, clientId: fake.clientId, clientSecret: fake.clientSecret },
      passkeys: { rpId: 'localhost', origins: ['http://localhost'] },
    });
    await setRole(h, USER, 'org-1', 'admin');
  }, 60_000);
  afterAll(async () => {
    await h?.close();
  });

  it('a body that is no JSON, whose text the error quotes', async () => {
    const res = await fetch(`${h.url}/api/sync/push`, { method: 'POST', headers: { ...headers, authorization: `Bearer ${await setRole(h, USER, 'org-1', 'admin')}` }, body: TEXT });
    await seen((l) => l.event === 'server-error' && l.path === '/api/sync/push');

    expect([res.status, leaks([...logged, ...raw])]).toEqual([500, []]);
    expect(logged.at(-1)).toMatchObject({ error: 'SyntaxError', code: 'invalid-json' });
  });

  it("a song's and an overlay's translation taken, refused, in a body cut off and in an import that is refused", async () => {
    const t = { partId: 'P', lang: 'uk', content: VERSE, sourceText: TEXT };
    const text = { kind: 'overlay', ownerId: 'O', elementId: 'a', lang: 'uk', content: VERSE, sourceText: TEXT };
    const calls = [
      ['createSong', { id: 'S', name: 'Ett' }],
      ['addSongPart', { id: 'P', songId: 'S', labelText: null, content: TEXT }],
      ['setPartTranslation', t],
      ['setPartTranslation', { ...t, lang: CODE }],
      ['setPartTranslation', { ...t, content: VERSE.repeat(500) }],
      ['confirmPartTranslation', { ...t, sourceText: VERSE.repeat(500) }],
      ['pasteTranslation', { songId: 'S', lang: CODE, parts: [{ partId: 'P', content: VERSE, sourceText: TEXT }] }],
      ['addTranslationLanguage', { lang: CODE }],
      ['createOverlay', { id: 'O', title: TEXT, page: { ...blankPage(), elements: [{ id: 'a', kind: 'text', x: 0, y: 0, w: 800, h: 160, text: TEXT, size: 96, bold: false, italic: false, align: 'center', color: null }] }, at: 1 }],
      ['setTextTranslation', text],
      ['setTextTranslation', { ...text, replaces: TEXT, content: TEXT }],
      ['setTextTranslation', { ...text, lang: CODE }],
      ['confirmTextTranslation', { ...text, content: VERSE.repeat(500) }],
    ] as const;
    const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: crypto.randomUUID(), mutations: calls.map(([name, args], i) => ({ id: i + 1, name, v: 1, args })) };
    const row = { id: `P:${CODE}`, song_id: 'S', part_id: 'P', lang: CODE, content: VERSE, source_text: TEXT };

    const pushed = await api<{ results: { id: number }[] }>(h, 'POST', '/api/sync/push', { user: USER, org: 'org-1', body, headers });
    const imported = await api(h, 'POST', '/api/import/legacy', { user: USER, org: 'org-1', body: { ...Object.fromEntries(LEGACY_TABLES.map((n) => [n, []])), song_part_translations: [row] }, headers });
    const before = logged.length;
    await fetch(`${h.url}/api/sync/push`, { method: 'POST', headers: { ...headers, authorization: `Bearer ${await setRole(h, USER, 'org-1', 'admin')}` }, body: JSON.stringify(body).slice(0, -20) });
    await waitFor(async () => logged.length > before, 5000);

    const { tables } = await serverDump(h, 'org-1', USER);
    expect([pushed.body.results.map((r) => r.id), imported.status]).toEqual([[4, 5, 6, 7, 8, 11, 12, 13], 400]);
    expect([tables.song_part_translations, tables.text_translations].map((rows) => rows.map((r) => r.content))).toEqual([[VERSE], [VERSE]]);
    expect(leaks([...logged, ...raw])).toEqual([]);
  });

  it('a report from a device of before, with the error\'s own text', async () => {
    const report = { message: `SyntaxError: ${TEXT} is not valid JSON`, stack: `SyntaxError: ${TEXT} is not valid JSON\n    at ${CODE} (https://${CODE}/${EMAIL}/index-Bx3f_91a.js:1:2)`, where: `/watch/${CODE}`, version: TOKEN };

    await api(h, 'POST', '/api/client-errors', { user: USER, org: 'org-1', body: report, headers });
    await seen((l) => l.event === 'client-error');

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.find((l) => l.event === 'client-error')).toEqual({ event: 'client-error', orgId: 'org-1', paired: false, browser: 'other', message: 'SyntaxError: invalid-json', stack: 'index.js:1:2', where: '/watch/*', version: null });
  });

  it('a report made by hand, each field in the form a true one has', async () => {
    const said = [
      { stack: `${CODE}.js:1:2\nindex-${CODE.slice(0, 8)}.js:1:2\n${PHONE}.js:1:2\nindex.js:${PHONE.slice(0, 7)}:${PHONE.slice(3)}` },
      { stack: `x\n    at f (https://h/${CODE}.js:3:4)\n    at g (https://h/index-${PHONE.slice(2)}.js:5:6)` },
      { version: PHONE },
      { numbers: Object.fromEntries(['minutes', 'pending', 'mediaError', 'readyState', 'networkState', 'width', 'height', 'seconds', 'mb'].map((n) => [n, Number(PHONE)])) },
      { ageMs: Number(PHONE.slice(0, 9)) },
      { message: `${CODE}: ${CODE}` },
      { message: `Error: mail-${PHONE}` },
      { where: `/${CODE}/${PHONE}` },
    ];
    const before = logged.length;

    for (const over of said) await api(h, 'POST', '/api/client-errors', { user: USER, org: 'org-1', body: { message: 'Error: other', stack: null, where: '/', version: null, ...over }, headers });
    await waitFor(async () => logged.length === before + said.length, 5000);

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.slice(before).map((l) => l.stack).slice(0, 2)).toEqual(['other:1:2\nindex.js:1:2\nother:1:2', 'other:3:4\nindex.js:5:6']);
  });

  it('a report that the sync stands still, with a text where its cause goes', async () => {
    const report = { kind: 'sync-stalled', message: `sync-stalled: ${CODE}`, stack: TEXT, where: `/kiosk/${CODE}`, version: CODE, numbers: { minutes: 10, pending: TEXT }, note: TEXT };

    await api(h, 'POST', '/api/client-errors', { user: USER, org: 'org-1', body: report, headers });
    await seen((l) => l.event === 'sync-stalled');

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.find((l) => l.event === 'sync-stalled')).toMatchObject({ message: 'sync-stalled: other', numbers: { minutes: 10 } });
  });

  it('a passkey and a Google sign-in refused', async () => {
    const b64 = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: CODE, origin: EMAIL })).toString('base64url');
    const credential = { id: CODE, rawId: CODE, type: 'public-key', response: { clientDataJSON: b64, authenticatorData: b64, signature: b64, userHandle: USER } };
    await api(h, 'POST', '/api/auth/passkey/finish', { body: { credential, deviceName: NAME }, headers });
    /** A sign-in begun in a browser, and its return from Google with `query`. */
    const back = async (query: Record<string, string>) => {
      const browser = new TestBrowser();
      const begun = await browser.fetch(`${h.url}/api/auth/google/begin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const toGoogle = await browser.fetch(h.url + ((await begun.json()) as { url: string }).url);
      const state = new URL(toGoogle.headers.get('location')!).searchParams.get('state')!;
      await browser.fetch(`${h.url}/api/auth/google/callback?${new URLSearchParams({ state, ...query })}`);
    };
    await back({ error: TEXT });
    await back({ error: 'access_denied' });
    await back({ code: TEXT });
    await fetch(`${h.url}/api/auth/google/callback?${new URLSearchParams({ state: TOKEN, code: CODE })}`, { headers });
    await seen((l) => l.event === 'google-refused' && l.reason === 'no-flow-cookie');

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.filter((l) => l.event === 'google-refused').map((l) => l.reason)).toEqual(['provider: other', 'provider: access_denied', 'exchange: token-400', 'no-flow-cookie']);
    expect(events(logged)).toContain('passkey-refused');
  });

  it('a bug report, whose words are the Superadmin\'s to read, not the log\'s', async () => {
    await api(h, 'POST', '/api/reports', { user: USER, org: 'org-1', body: { text: TEXT, shot: null, state: { page: `/watch/${CODE}` } }, headers });
    await seen((l) => l.event === 'bug-report');

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.find((l) => l.event === 'bug-report')).toEqual({ event: 'bug-report', id: expect.any(String), orgId: 'org-1' });
  });

  it('a presenting window that drops and comes back, its session, presentation and device named after someone', async () => {
    const state = ownState(CODE, { presentationName: NAME, deviceName: NAME, slide: null });
    const presents = async (awayMs?: number) => {
      const w = await Window.open(h, 'org-1', USER);
      w.send({ type: 'own', state, awayMs });
      await waitFor(async () => w.messages.some((m) => m.type === 'sessions' && m.sessions[0]?.ownerOnline === true), 5000);
      return w;
    };

    (await presents()).ws.close(4000, NAME);
    await seen((l) => l.event === 'live-owner-lost');
    const back = await presents(1_000);
    await seen((l) => l.event === 'live-owner-back');
    back.close();

    expect(leaks([...logged, ...raw])).toEqual([]);
    expect(logged.find((l) => l.event === 'live-owner-back')).toMatchObject({ orgId: 'org-1', sessionId: 'other', awayMs: 1_000 });
  });

  it("a shown song's translations, as they should be and not", async () => {
    const shown = (translations: unknown) => ({ kind: 'song', text: VERSE, verses: null, image: null, credits: NAME, themeId: 'dark', overlay: null, translations }) as never;
    const w = await Window.open(h, 'org-1', USER);

    for (const [rev, translations] of [[{ lang: 'uk', text: VERSE }], VERSE, [{ lang: CODE.repeat(9), text: TEXT }], [{ lang: 'uk', text: VERSE.repeat(900) }]].entries()) {
      const taken = w.sessions((s) => s[0]?.pointer.rev === rev);
      w.send({ type: 'own', state: ownState('S-uk', { slide: shown(translations), pointer: { itemId: 'I1', partIndex: 0, black: false, overlayId: null, rev } }) });
      await taken;
    }
    w.close();

    expect(leaks([...logged, ...raw])).toEqual([]);
  });

  it('an assistant\'s call that fails', async () => {
    // The key's maker is a Superadmin's to let use MCP.
    const su = await setRole(h, 'su', 'org-1', 'superAdmin');
    await api(h, 'PUT', `/api/users/${USER}/mcp`, { token: su, body: { enabled: true } });
    const key = await api<{ key?: string; token?: string }>(h, 'POST', '/api/auth/mcp-keys', { user: USER, org: 'org-1', body: { name: NAME } });
    const bearer = (key.body.key ?? key.body.token)!;

    await api(h, 'POST', '/api/mcp', { token: bearer, body: { jsonrpc: '2.0', id: 1, method: TEXT, params: {} }, headers });
    await fetch(`${h.url}/api/mcp`, { method: 'POST', headers: { ...headers, authorization: `Bearer ${bearer}` }, body: TEXT });

    expect(leaks([...logged, ...raw])).toEqual([]);
  });
});

describe('the log of what goes on without a request, given markers', () => {
  const failing = () => Promise.reject(new Error(TEXT));

  it('a mail refused, with the address in the answer', async () => {
    const logged: Line[] = [];
    const sql = nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'));
    await migrateGlobal(sql);
    const accounts = new Accounts(sql);
    const mailer = resendMailer({ apiKey: TOKEN, from: EMAIL, fetch: async () => new Response(JSON.stringify({ message: TEXT }), { status: 422 }) });
    const app = authRoutes({ accounts, setupToken: null, clientAddress: () => ADDRESS, google: null, passkeys: null, mail: { mailer, appUrl: 'https://app.example.org' }, log: (e) => logged.push(e) });
    const setup = await accounts.members.setup({ name: NAME, orgName: NAME });
    if (setup === 'setup-done') throw new Error('setup');
    await sql.run('UPDATE users SET email = ?, email_confirmed = 1 WHERE id = ?', [EMAIL, setup.userId]);
    const { token } = await accounts.members.createSession(setup.userId, setup.orgId, NAME);
    const post = (path: string, body: unknown) => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

    await post('/api/invitations', { email: `ny-${EMAIL}`, role: 'user' });
    await post('/api/auth/recover', { email: EMAIL });
    await waitFor(async () => logged.length === 2, 2000); // the second goes on after its answer

    expect(logged).toEqual([
      { event: 'mail-failed', orgId: setup.orgId, error: 'Error', code: 'mail-422', at: expect.any(Array) },
      { event: 'background-failed', error: 'Error', code: 'mail-422', at: expect.any(Array) },
    ]);
    expect(leaks(logged)).toEqual([]);
  });

  it('the hour\'s work, a calendar that cannot be read, and an organisation that cannot be opened', async () => {
    const logged: Line[] = [];
    const log = (e: Line) => void logged.push(e);
    await hourly({ orgs: [{ id: 'org-1', name: NAME }], object: () => ({ fetch: failing }), backupUsers: async () => [{ name: NAME, email: EMAIL, role: 'user', google: [] }], budget: 1, log });
    await hourly({ orgs: [{ id: 'org-1', name: NAME }], object: () => ({ fetch: async () => Response.json({ made: true, copied: 1, gone: [CODE], fetched: 1 }) }), backupUsers: async () => [], budget: 1, log });
    await fetchedAndRead(async () => new TextEncoder().encode('BEGIN:VCALENDAR\r\nEND:VCALENDAR'), 'org-1', { id: TEXT, url: `https://example.org/${CODE}` }, { today: '2026-12-30', zone: 'Europe/Stockholm' }, log, () => {
      throw new Error(TEXT);
    });
    await refreshEveryHour(async () => ['org-1'], () => {
      throw new Error(TEXT);
    }, failing, log, 0).refreshAll();

    expect(events(logged)).toEqual(['backup', 'backup-failed', 'subscription-unreadable', 'subscriptions', 'subscriptions-failed']);
    expect(leaks(logged)).toEqual([]);
  });

  it('a database that will not open, and what is thrown on for the platform to write', async () => {
    const logged: Line[] = [];
    const log = (e: Line) => void logged.push(e);
    const thrown = (e: unknown) => [String(e), (e as Error).stack];

    const org = await failing().catch((cause: Error) => {
      try {
        return openedOrg(log, 'org-1', () => TEXT, () => {
          throw cause;
        });
      } catch (e) {
        return thrown(e);
      }
    });
    const global = await openedGlobal(log, () => ({ all: failing, run: failing, batch: failing })).catch(thrown);

    expect(logged).toMatchObject([
      { event: 'migration-failed', scope: 'org', from: null, code: 'other' },
      { event: 'migration-failed', scope: 'global', from: null, code: 'other' },
    ]);
    expect(leaks([...logged, org, global])).toEqual([]);
  });
});
