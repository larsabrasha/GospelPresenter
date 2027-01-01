// A Sunday's load on the Worker, for k6 (docs/robustness-testing.md, "A Sunday's load on the Worker"; the numbers in
// docs/cloudflare.md, "Load"). Each church: 10 devices syncing (a poke socket each, a pull on each poke, three of them
// editing songs), one operator's live socket changing the slide every few seconds, 3 paired screens and 50 phones on
// `/watch` holding their output's stream. Needs the debug routes (SPIKE_DEBUG=1), so never a production Worker.
//
//   k6 run -e BASE=http://127.0.0.1:8799 scripts/load/sunday.js                          # one church, 3 minutes
//   k6 run -e BASE=… -e CHURCHES=20 scripts/load/sunday.js                               # 20 at once
//   k6 run -e BASE=… -e CHURCHES=100 -e MODE=ramp -e RAMP=10m scripts/load/sunday.js     # 1 to 100 churches, past the limit
//   k6 run -e BASE=… -e WATCHERS=200 -e LANGUAGES=5 scripts/load/sunday.js               # 200 phones, songs in 5 languages more
//
// scripts/load/run-local.mjs starts `wrangler dev` and runs this with the Worker's CPU noted around it.
//
// How late a slide is on a phone is measured from the operator's sending it to k6 reading it on the phone's socket.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/websockets';
import { setInterval, setTimeout, clearInterval, clearTimeout } from 'k6/timers';

const BASE = (__ENV.BASE || 'http://127.0.0.1:8799').replace(/\/$/, '');
if (/gospelpresenter\.com/.test(BASE)) throw new Error('never load a production or shared environment');
const WS_BASE = BASE.replace(/^http/, 'ws');
const CHURCHES = Number(__ENV.CHURCHES || 1);
const MODE = __ENV.MODE || 'steady';
const DURATION = __ENV.DURATION || '3m';
const RAMP = __ENV.RAMP || '10m';
const PER_CHURCH = { devices: 10, editors: 3, operators: 1, screens: 3, watchers: Number(__ENV.WATCHERS || 50) };
/** The languages each slide is also sent in (spec 04 LIVE-R81), a made-up verse in each; 0 as a church without them. */
const LANGUAGES = ['uk', 'am', 'en', 'ar', 'fa', 'pl', 'de', 'fr', 'es', 'fi'].slice(0, Number(__ENV.LANGUAGES || 0));
const VERSE = 'Світло прокидається над містом\nі ми збираємось тут знову\nКожен ранок несе обіцянку\nпро майбутнє і про друга';
/** How often an editing device changes a song, and the operator the slide (ms, ± half). */
const EDIT_EVERY = Number(__ENV.EDIT_EVERY || 30_000);
const SLIDE_EVERY = Number(__ENV.SLIDE_EVERY || 6_000);

// The sync wire's schema version, read from the source so a schema bump does not need this file changed.
const SCHEMA_VERSION = Number(/SCHEMA_VERSION = (\d+)/.exec(open('../../packages/core/src/org-schema.ts'))[1]);
const PROTOCOL = 1;

/** A device's first pull, every row of the church, apart from the pulls after a poke. */
const firstPullMs = new Trend('gp_first_pull_ms', true);
const pullMs = new Trend('gp_pull_ms', true);
const pushMs = new Trend('gp_push_ms', true);
const pokeToPullMs = new Trend('gp_poke_to_rows_ms', true);
/** Everything that went wrong; the counters after it say what. */
const refused = new Counter('gp_refused');
const pushFailed = new Counter('gp_push_failed');
const pullFailed = new Counter('gp_pull_failed');
const mutationRefused = new Counter('gp_mutation_refused');
const liveErrors = new Counter('gp_live_errors');
const pokeClosed = new Counter('gp_poke_socket_closed_by_server');
const liveClosed = new Counter('gp_live_socket_closed_by_server');
/** An output's socket that ended before the session did: closed after it opened, or never opened. */
const outputClosed = new Counter('gp_output_socket_closed');
const outputRefused = new Counter('gp_output_socket_refused');
const viewers = new Trend('gp_output_viewers');
/** From the operator's sending a slide to a phone's having it; not the one a phone gets as it opens, which is older. */
const slideMs = new Trend('gp_slide_ms', true);
const failed = (counter, n = 1) => {
  counter.add(n, atTag());
  refused.add(n, atTag());
};

function seconds(d) {
  const m = /^(\d+)(ms|s|m|h)$/.exec(d);
  return Number(m[1]) * { ms: 0.001, s: 1, m: 60, h: 3600 }[m[2]];
}
const TOTAL_S = MODE === 'ramp' ? seconds(RAMP) + 60 : seconds(DURATION);

/** k6's scenarios: steady holds CHURCHES churches for DURATION; ramp adds churches evenly over RAMP, then holds a minute. */
function scenario(fn, perChurch) {
  if (MODE === 'ramp') {
    return {
      executor: 'ramping-vus',
      exec: fn,
      startVUs: perChurch,
      stages: [{ duration: RAMP, target: perChurch * CHURCHES }, { duration: '1m', target: perChurch * CHURCHES }],
      gracefulRampDown: '10s',
      gracefulStop: '15s',
    };
  }
  return { executor: 'per-vu-iterations', exec: fn, vus: perChurch * CHURCHES, iterations: 1, maxDuration: `${TOTAL_S + 60}s`, gracefulStop: '15s' };
}

/**
 * In a ramp, a pull's or a push's time is tagged with how many churches ran at that moment, rounded up to a tenth of
 * CHURCHES (`at`), so the summary shows where it began to slow; the thresholds only make k6 list each tenth.
 */
const STEP = Math.max(1, Math.ceil(CHURCHES / 10));
const AT = MODE === 'ramp' ? Array.from({ length: Math.ceil(CHURCHES / STEP) }, (_, i) => String((i + 1) * STEP)) : [];
function churchesNow() {
  if (MODE !== 'ramp') return CHURCHES;
  const share = Math.min(1, (Date.now() - exec.scenario.startTime) / 1000 / seconds(RAMP));
  return 1 + (CHURCHES - 1) * share;
}
const atTag = () => {
  if (MODE !== 'ramp') return {};
  try {
    return { at: String(Math.min(CHURCHES, Math.ceil(churchesNow() / STEP) * STEP)) };
  } catch {
    return {}; // setup() has no scenario
  }
};
const byLoad = Object.fromEntries(AT.flatMap((at) => [`gp_pull_ms{at:${at}}`, `gp_push_ms{at:${at}}`, `gp_refused{at:${at}}`].map((m) => [m, [m.startsWith('gp_refused') ? 'count>=0' : 'max>=0']])));

export const options = {
  setupTimeout: `${60 + CHURCHES * 5}s`,
  scenarios: {
    devices: scenario('syncingDevice', PER_CHURCH.devices),
    operator: scenario('operator', PER_CHURCH.operators),
    screens: scenario('screen', PER_CHURCH.screens),
    watchers: scenario('watcher', PER_CHURCH.watchers),
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(99)', 'max'],
  thresholds: {
    // Not limits the app promises: they make a run that broke show as failed.
    gp_refused: ['count<1'],
    http_req_failed: ['rate<0.01'],
    // Always true: it puts the seeding's requests apart in the summary, for run-local.mjs to leave out.
    'http_reqs{phase:setup}': ['count>=0'],
    ...byLoad,
  },
};

const json = (token) => ({ headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | (c === 'x' ? 0 : 8)).toString(16).slice(-1));
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const code = () => Array.from({ length: 7 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
const jitter = (ms) => ms / 2 + Math.random() * ms;

function session(userId, orgId, role) {
  const r = http.post(`${BASE}/api/debug/session`, JSON.stringify({ userId, orgId, role }), { ...json(), tags: { phase: 'setup' } });
  if (r.status !== 200) fail(`debug session: ${r.status} ${r.body} (is SPIKE_DEBUG=1 set?)`);
  return r.json('token');
}

/** One device's sync state, as the app's SyncClient keeps it. */
class Client {
  constructor(token) {
    this.token = token;
    this.clientId = uuid();
    this.cookie = null;
    this.lastMutationId = 0;
    this.nextId = 1;
    /** Mutations not yet confirmed, sent again with the next push as the app does. */
    this.pending = [];
  }
  push(mutations, tags = {}) {
    this.pending.push(...mutations.map((m) => ({ id: this.nextId++, v: 1, ...m })));
    const body = { protocol: PROTOCOL, schemaVersion: SCHEMA_VERSION, clientId: this.clientId, mutations: this.pending };
    const r = http.post(`${BASE}/api/sync/push`, JSON.stringify(body), { ...json(this.token), tags: { name: 'push', ...tags } });
    pushMs.add(r.timings.duration, atTag());
    const ok = check(r, { 'push 200': (x) => x.status === 200 });
    if (!ok) failed(pushFailed);
    else {
      this.pending = [];
      if (r.json('results').length) failed(mutationRefused, r.json('results').length);
    }
    return ok;
  }
  /** Pulls until no page is left; returns the rows patched. */
  pull() {
    let rows = 0;
    for (;;) {
      const body = { protocol: PROTOCOL, schemaVersion: SCHEMA_VERSION, clientId: this.clientId, cookie: this.cookie, lastMutationId: this.lastMutationId };
      const r = http.post(`${BASE}/api/sync/pull`, JSON.stringify(body), { ...json(this.token), tags: { name: 'pull' } });
      (this.cookie === null ? firstPullMs : pullMs).add(r.timings.duration, atTag());
      if (!check(r, { 'pull 200': (x) => x.status === 200 })) {
        failed(pullFailed);
        return rows;
      }
      const b = r.json();
      this.cookie = b.cookie;
      this.lastMutationId = b.lastMutationId;
      rows += b.patch.length;
      if (!b.more) return rows;
    }
  }
}

/** Makes the churches: users with sessions, 20 songs of four parts, a presentation, 3 screens and a public output. */
export function setup() {
  const run = uuid().slice(0, 8);
  const churches = [];
  for (let c = 0; c < CHURCHES; c++) {
    const org = `load-${run}-${c}`;
    // Users of this church only: a user's sessions past ACCOUNT_LIMITS.activeSessionsPerUser are revoked.
    const admin = session(`${org}-operator`, org, 'admin');
    const devices = Array.from({ length: PER_CHURCH.devices }, (_, i) => session(`${org}-device-${i}`, org, i === 0 ? 'admin' : 'user'));
    const seed = new Client(admin);
    const mutations = [];
    for (let s = 0; s < 20; s++) {
      mutations.push({ name: 'createSong', args: { id: `S${s}`, name: `Sång ${s}` } });
      for (let p = 0; p < 4; p++) mutations.push({ name: 'addSongPart', args: { id: `S${s}P${p}`, songId: `S${s}`, labelText: `Vers ${p + 1}`, content: `Rad ett i vers ${p + 1}\nRad två\nRad tre\nRad fyra` } });
    }
    mutations.push({ name: 'createPresentation', args: { id: 'P', name: 'Söndag' } });
    for (let s = 0; s < 8; s++) mutations.push({ name: 'addSongToPresentation', args: { itemId: `I${s}`, presentationId: 'P', songId: `S${s}` } });
    const screens = [code(), code(), code()];
    const watch = code();
    screens.forEach((c2, i) => mutations.push({ name: 'createDisplay', args: { id: `D${i}`, name: `Skärm ${i + 1}`, code: c2, kind: 'screen' } }));
    mutations.push({ name: 'createDisplay', args: { id: 'W', name: 'Kyrkkaffet', code: watch, kind: 'public' } });
    for (const lang of LANGUAGES) mutations.push({ name: 'addTranslationLanguage', args: { lang } });
    if (!seed.push(mutations, { phase: 'setup' })) fail(`seeding ${org} failed`);
    churches.push({ org, admin, devices, screens, watch });
  }
  // A mark in wrangler's log: run-local.mjs notes the CPU from here, so the seeding is not counted.
  http.get(`${BASE}/api/load-setup-done`, { tags: { phase: 'setup' }, responseCallback: http.expectedStatuses(404) });
  return { churches };
}

/**
 * The k6 iteration's place: which church, and which of its devices, screens or phones. It starts within SPREAD
 * seconds (default 10), as a church's devices do not all connect in the same millisecond; SPREAD=0 is that burst.
 */
function place(perChurch) {
  const i = exec.scenario.iterationInTest;
  sleep(Math.random() * Number(__ENV.SPREAD ?? 10));
  return { church: Math.floor(i / perChurch) % CHURCHES, index: i % perChurch };
}

/** A device in the app: a poke socket, a pull on each poke; an editor also changes a song now and then. */
export function syncingDevice(data) {
  const { church, index } = place(PER_CHURCH.devices);
  const ch = data.churches[church];
  const client = new Client(ch.devices[index]);
  client.pull();
  const editor = index < PER_CHURCH.editors;
  const ws = new WebSocket(`${WS_BASE}/api/sync/poke`, ['gp.v1', `gp.auth.${client.token}`]);
  let edit;
  let poll;
  let done = false;
  ws.addEventListener('open', () => {
    if (editor) {
      const go = () => {
        if (done) return;
        const s = Math.floor(Math.random() * 20);
        const p = Math.floor(Math.random() * 4);
        client.push([{ name: 'updateSongPart', args: { id: `S${s}P${p}`, content: `Ändrad av enhet ${index} ${Date.now()}\nRad två\nRad tre` } }], { kind: 'edit' });
        edit = setTimeout(go, jitter(EDIT_EVERY));
      };
      edit = setTimeout(go, jitter(EDIT_EVERY));
    }
    // The app pulls on its own now and then too, in case a poke was missed.
    poll = setInterval(() => client.pull(), 60_000);
  });
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.type !== 'poke') return;
    const t = Date.now();
    if (client.pull() > 0) pokeToPullMs.add(Date.now() - t);
  });
  // A socket that fails or is refused closes too, and is counted there.
  ws.addEventListener('close', () => {
    if (!done) failed(pokeClosed);
    done = true;
    clearTimeout(edit);
    clearInterval(poll);
  });
  setTimeout(() => {
    done = true;
    ws.close();
  }, sessionMs());
}

/** The operator's live socket: an own session sending to the three screens and the public output, a slide every few seconds. */
export function operator(data) {
  const { church } = place(PER_CHURCH.operators);
  const ch = data.churches[church];
  const ws = new WebSocket(`${WS_BASE}/api/live/socket`, ['gp.v1', `gp.auth.${ch.admin}`]);
  let rev = 0;
  let timer;
  let ping;
  let done = false;
  const send = () => {
    rev++;
    const part = rev % 4;
    const item = Math.floor(rev / 4) % 8;
    ws.send(
      JSON.stringify({
        type: 'own',
        state: {
          sessionId: `live-${church}`,
          presentationId: 'P',
          presentationName: 'Söndag',
          deviceName: 'Datorn i kyrksalen',
          remote: true,
          pointer: { itemId: `I${item}`, partIndex: part, black: false, overlayId: null, rev },
          outputs: ['D0', 'D1', 'D2', 'W'],
          takeOver: ['D0', 'D1', 'D2', 'W'],
          slide: {
            kind: 'song',
            text: `Vers ${part + 1} av sång ${item}\nRad två\nRad tre`,
            verses: null,
            image: null,
            credits: `Anna ${Date.now()}`, // when it was sent, for the phones to tell how late it is
            themeId: 'light',
            overlay: null,
            ...(LANGUAGES.length ? { translations: LANGUAGES.map((lang) => ({ lang, text: VERSE })) } : {}),
          },
          canvas: null,
          audio: null,
          video: null,
        },
      }),
    );
  };
  ws.addEventListener('open', () => {
    send();
    const next = () => {
      if (done) return;
      send();
      timer = setTimeout(next, jitter(SLIDE_EVERY));
    };
    timer = setTimeout(next, jitter(SLIDE_EVERY));
    ping = setInterval(() => ws.send('{"type":"ping"}'), 20_000);
  });
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'error') failed(liveErrors);
    // The operator sees how many follow each output: proof the streams reached the church's object.
    if (m.type === 'sessions') for (const s of m.sessions) for (const o of s.outputs ?? []) viewers.add(o.viewers ?? 0, { output: o.id === 'W' ? 'public' : 'screen' });
  });
  ws.addEventListener('close', () => {
    if (!done) failed(liveClosed);
    done = true;
    clearTimeout(timer);
    clearInterval(ping);
  });
  setTimeout(() => {
    done = true;
    ws.close();
  }, sessionMs());
}

/** An output's socket held for the whole session (LIVE-R35), pinged every 15 s as the page does, opened again if it ends. */
function follow(kind, codeOf) {
  return (data) => {
    const { church, index } = place(kind === 'display' ? PER_CHURCH.screens : PER_CHURCH.watchers);
    const ch = data.churches[church];
    const viewer = uuid().replace(/-/g, '').slice(0, 16);
    const until = Date.now() + sessionMs();
    const open = () => {
      const ws = new WebSocket(`${WS_BASE}/api/${kind}/${codeOf(ch, index)}/socket?v=${viewer}`);
      let opened = false;
      let ping;
      let slides = 0;
      ws.addEventListener('open', () => {
        opened = true;
        ping = setInterval(() => ws.send('{"type":"ping"}'), 15_000);
      });
      if (kind === 'watch')
        ws.addEventListener('message', (e) => {
          const at = Date.now();
          const sent = /"credits":"Anna (\d+)"/.exec(e.data);
          if (sent && slides++ > 0) slideMs.add(at - Number(sent[1]));
        });
      ws.addEventListener('close', () => {
        clearInterval(ping);
        if (Date.now() >= until - 1000) return;
        failed(opened ? outputClosed : outputRefused);
        // A page opens its socket again after a moment, as the app's does.
        setTimeout(open, Math.min(5000, until - Date.now()));
      });
      setTimeout(() => ws.close(), Math.max(0, until - Date.now()));
    };
    open();
  };
}

export const screen = follow('display', (ch, index) => ch.screens[index]);
export const watcher = follow('watch', (ch) => ch.watch);

/** How long this iteration's session lasts: to the end of the run, as a Sunday's devices stay connected. */
function sessionMs() {
  const elapsed = (Date.now() - exec.scenario.startTime) / 1000;
  return Math.max(5, TOTAL_S - elapsed) * 1000;
}
