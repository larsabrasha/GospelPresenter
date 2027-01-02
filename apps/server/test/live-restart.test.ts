// The live hub after its server started again (spec 04 LIVE-R24, issue 71): the sessions and what is bound to them are
// in the database, but who is connected is not. A hub made anew on the same database is the restart; the clock and
// the timers are the test's. The same over real sockets, on every adapter, is in screens-restart.test.ts.
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ABANDONED_SESSION_MS, type LiveServerMessage, type WatchEvent } from '@gp/core';
import { LiveHub } from '../src/live-hub.ts';
import { nextOrder, type LiveSocket } from '../src/live-socket.ts';
import { SCREEN_GRACE_MS } from '../src/live-viewers.ts';
import { ownState } from './live-window.ts';

const require = createRequire(import.meta.url);

function store() {
  const { DatabaseSync: Db } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
  const db = new Db(':memory:');
  db.exec('CREATE TABLE displays (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL)');
  db.exec('CREATE TABLE org_settings (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
  for (const id of ['K1', 'K2']) db.exec(`INSERT INTO displays (id, name, code, kind) VALUES ('${id}', '${id}', 'code-${id}', 'screen')`);
  return { query: (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[] };
}

type Sessions = Extract<LiveServerMessage, { type: 'sessions' }>;

/** A window's socket, and what it heard. */
class Owner implements LiveSocket {
  owns: string[] = [];
  readonly role = 'admin';
  got: LiveServerMessage[] = [];
  constructor(
    readonly id: string,
    readonly userId: string,
    readonly order: number,
  ) {}
  send(m: string) {
    this.got.push(JSON.parse(m) as LiveServerMessage);
  }
  /** The newest sessions list it got. */
  get list(): Sessions {
    return this.got.filter((m): m is Sessions => m.type === 'sessions').at(-1)!;
  }
  /** The outputs bound to `sessionId`, as it was last told. */
  bound(sessionId = 'S1'): string[] {
    return this.list.sessions.find((s) => s.id === sessionId)?.outputs.map((o) => o.id) ?? [];
  }
}

const canvas = (text: string) => ({ slide: { kind: 'song' as const, text, verses: null, image: null, credits: null }, themeId: 'classic', overlay: null });
/** A report that shows `text` on `outputs`. */
const showing = (sessionId: string, text: string, outputs: string[], over: Parameters<typeof ownState>[1] = {}) => ownState(sessionId, { outputs, canvas: canvas(text), ...over });

/** A server that can start again on its database, on a clock the test moves; its timers run as `pass` moves the clock. */
function server() {
  const db = store();
  const clock = { now: 1_000_000 };
  let timers: { fn: () => void; at: number }[] = [];
  let listed: Owner[] = [];
  let sockets = 0;
  const start = () => new LiveHub(db, () => listed, () => clock.now, () => undefined, (fn, ms) => void timers.push({ fn, at: clock.now + ms }));
  let hub = start();
  return {
    db,
    clock,
    hub: () => hub,
    timers: () => timers,
    /** Every connection and timer is gone, and a new hub starts on the same database. */
    restart() {
      listed = [];
      timers = [];
      hub = start();
    },
    /** A window connects, and reports `state` if it presents. */
    connect(userId: string, state?: ReturnType<typeof ownState>): Owner {
      const s = new Owner(`${userId}-${++sockets}`, userId, nextOrder(listed));
      listed.push(s);
      hub.opened(s);
      if (state) this.report(s, state);
      return s;
    },
    report: (s: Owner, state: ReturnType<typeof ownState>) => hub.message(s, JSON.stringify({ type: 'own', state })),
    /** The window's connection breaks. */
    drop(s: Owner) {
      listed = listed.filter((o) => o !== s);
      hub.closed(s, 1006);
    },
    /** The screen's page connects; what it is sent, and how to break its connection. */
    screen(id: string) {
      const got: WatchEvent[] = [];
      const viewer = { send: (e: WatchEvent) => void got.push(e), close: () => undefined };
      const [d] = db.query('SELECT code FROM displays WHERE id = ?', [id]) as { code: string }[];
      hub.watch(id, d!.code, `v-${id}`, viewer, { orgName: 'Kyrkan', outputName: id }, true);
      return { shown: () => shownOf(got), all: () => got.map((e) => shownOf([e])).filter((x) => x !== undefined), close: () => hub.unwatch(id, `v-${id}`, viewer) };
    },
    /** Time passes: the timers due by then run, in order, each at its moment. */
    pass(ms: number) {
      const end = clock.now + ms;
      for (;;) {
        const next = timers.filter((t) => t.at <= end).toSorted((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers = timers.filter((t) => t !== next);
        clock.now = next.at;
        next.fn();
      }
      clock.now = end;
    },
  };
}

/** What a screen draws after the events it got: a slide's text, 'black', or 'name' when nothing is sent to it. */
function shownOf(events: WatchEvent[]): string | undefined {
  const last = events.filter((e) => e.type === 'canvas' || e.type === 'idle').at(-1);
  return last && (last.type === 'idle' ? 'name' : (last.canvas?.slide?.text ?? 'black'));
}

/** Anna presents S1 on K1, and the server has just started again: no one is back yet. */
function restarted(outputs = ['K1']) {
  const s = server();
  for (const id of outputs) s.screen(id);
  s.connect('anna', showing('S1', 'Vers 1', outputs));
  s.restart();
  return s;
}

describe('live hub: the server starts again while presenting (LIVE-R24)', () => {
  it('keeps the screen on when the presenter is back before it, and shows the slide as soon as it is back', () => {
    const s = restarted();

    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));
    s.pass(2_000);
    const tv = s.screen('K1');

    expect([anna.bound(), tv.all()]).toEqual([['K1'], ['Vers 2']]);
  });

  it('keeps the screen on when it is back before the presenter: it shows its last slide, then the next', () => {
    const s = restarted();

    const tv = s.screen('K1');
    s.pass(2_000);
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));

    expect([anna.bound(), tv.all()]).toEqual([['K1'], ['Vers 1', 'Vers 2']]);
  });

  it('lists the screen as online from the first list the presenter gets, so its window does not switch it off', () => {
    const s = restarted();

    const anna = s.connect('anna');

    expect(anna.list.online).toEqual(['K1']);
  });

  it('switches the screen off 15 s after the presenter is back when it does not come', () => {
    const s = restarted();
    s.pass(60_000);
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));

    s.pass(SCREEN_GRACE_MS - 1);
    const before = [anna.bound(), anna.list.online];
    s.pass(1);

    expect([before, anna.bound(), anna.list.online]).toEqual([[['K1'], ['K1']], [], []]);
  });

  it('counts the 15 s from the first report, not from each slide change', () => {
    const s = restarted();
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));
    s.pass(10_000);
    s.report(anna, showing('S1', 'Vers 3', ['K1'], { pointer: { itemId: 'I1', partIndex: 2, black: false, overlayId: null, rev: 3 } }));

    s.pass(5_000);

    expect(anna.bound()).toEqual([]);
  });

  it('switches the screen on again by itself when it comes a minute after the presenter', () => {
    const s = restarted();
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));
    s.pass(60_000);

    const tv = s.screen('K1');

    expect([anna.bound(), tv.shown(), anna.got.at(-1)]).toEqual([['K1'], 'Vers 2', { type: 'rejoined', sessionId: 'S1', outputs: ['K1'] }]);
  });

  it('starts no timer as it starts, which would keep an organisation’s object on Cloudflare awake', () => {
    const s = restarted();

    s.pass(10 * 60_000);

    expect([s.timers(), s.connect('bo').bound()]).toEqual([[], ['K1']]);
  });

  it('waits for each of several screens on its own', () => {
    const s = restarted(['K1', 'K2']);
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1', 'K2']));
    s.pass(5_000);
    const tv = s.screen('K1');

    s.pass(SCREEN_GRACE_MS);

    expect([anna.bound(), anna.list.online, tv.shown()]).toEqual([['K1'], ['K1'], 'Vers 2']);
  });

  it('gives two who present their own screen back each, with no question of taking over', () => {
    const s = server();
    s.screen('K1');
    s.screen('K2');
    s.connect('anna', showing('S1', 'Annas', ['K1']));
    s.connect('bo', showing('S2', 'Bos', ['K2']));
    s.restart();

    const bo = s.connect('bo', showing('S2', 'Bos', ['K2']));
    const anna = s.connect('anna', showing('S1', 'Annas', ['K1']));

    expect([s.screen('K1').shown(), s.screen('K2').shown()]).toEqual(['Annas', 'Bos']);
    expect([...anna.got, ...bo.got].filter((m) => m.type === 'error')).toEqual([]);
  });

  it('starts no 15 s for the screen of one still away when another who presents reports', () => {
    const s = server();
    s.screen('K1');
    s.connect('anna', showing('S1', 'Annas', ['K1']));
    s.connect('bo', showing('S2', 'Bos', []));
    s.restart();
    s.connect('bo', showing('S2', 'Bos', []));

    s.pass(60_000);

    expect(s.connect('anna', showing('S1', 'Annas', ['K1'])).bound()).toEqual(['K1']);
  });

  it('leaves a screen another session took over with that one', () => {
    const s = restarted();
    const bo = s.connect('bo', showing('S2', 'Bos', ['K1'], { takeOver: ['K1'] }));
    const anna = s.connect('anna', showing('S1', 'Annas', ['K1']));

    const tv = s.screen('K1');

    expect([bo.bound('S2'), anna.bound('S1'), tv.shown()]).toEqual([['K1'], [], 'Bos']);
    expect(anna.got).toContainEqual({ type: 'error', error: 'output-taken' });
  });

  it.each([1, 3])('keeps the screen on through %i more restarts in a row, one within the 15 s', (times) => {
    const s = restarted();
    for (let i = 0; i < times; i++) {
      s.connect('anna', showing('S1', 'Vers 2', ['K1']));
      s.pass(10_000);
      s.restart();
    }

    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));
    s.pass(10_000);
    const tv = s.screen('K1');

    expect([anna.bound(), tv.all()]).toEqual([['K1'], ['Vers 2']]);
  });

  it('takes a screen put back as the object woke for connected: its presenter’s report starts no 15 s', () => {
    const s = restarted();
    const viewer = { send: () => undefined, close: () => undefined };
    s.hub().restoreViewer('K1', 'v-K1', { viewer, code: 'code-K1', screen: true, address: '' });
    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));

    s.pass(SCREEN_GRACE_MS + 1);

    expect(anna.bound()).toEqual(['K1']);
  });
});

describe('live hub: a screen that is not to come back after a restart (LIVE-R24)', () => {
  it('lets go of one switched off while the server was away', () => {
    const s = restarted();
    const anna = s.connect('anna', showing('S1', 'Vers 2', []));

    const tv = s.screen('K1');

    expect([anna.bound(), anna.list.online, tv.shown()]).toEqual([[], ['K1'], 'name']);
  });

  it('lets go of one switched off meanwhile whose page was back after 20 s and the presenter after 47 s', () => {
    const s = restarted();
    s.pass(20_000);
    const tv = s.screen('K1');
    s.pass(27_000);

    const anna = s.connect('anna', showing('S1', 'Vers 2', []));

    expect([anna.bound(), tv.all(), anna.got.filter((m) => m.type === 'rejoined')]).toEqual([[], ['Vers 1', 'name'], []]);
  });

  it('is offline once its session was ended by another', () => {
    const s = restarted();
    const bo = s.connect('bo');

    s.hub().message(bo, JSON.stringify({ type: 'end', sessionId: 'S1' }));

    expect([bo.list.online, s.screen('K1').shown()]).toEqual([[], 'name']);
  });

  it('is offline once its session ran out, its owner never back (LIVE-R50)', () => {
    const s = restarted();
    s.pass(ABANDONED_SESSION_MS + 1);

    const bo = s.connect('bo');

    expect([bo.list.sessions, bo.list.online]).toEqual([[], []]);
  });

  it('is gone once it was deleted', () => {
    const s = restarted();
    s.db.query(`DELETE FROM displays WHERE id = 'K1'`);
    s.hub().displaysChanged();

    const anna = s.connect('anna', showing('S1', 'Vers 2', ['K1']));

    expect([anna.bound(), anna.list.online]).toEqual([[], []]);
  });

  it('was off already: a screen no session shows on is not online after a restart', () => {
    const s = server();
    s.screen('K2');
    s.connect('anna', showing('S1', 'Vers 1', []));
    s.restart();

    expect(s.connect('anna').list.online).toEqual([]);
  });
});

describe('live hub: a screen and its presenter both away, no restart (LIVE-R24)', () => {
  const rejoined = [{ type: 'rejoined', sessionId: 'S1', outputs: ['K1'] }];

  it('switches the screen on again when it is back after an app that started again and went on without it', () => {
    const s = server();
    const tv = s.screen('K1');
    s.drop(s.connect('anna', showing('S1', 'Vers 1', ['K1'])));
    tv.close();
    s.pass(SCREEN_GRACE_MS + 5_000);
    const app = s.connect('anna');
    const frozen = app.bound(); // what Fortsätta takes up: the screen is no longer in it
    s.report(app, showing('S1', 'Vers 1', frozen));

    const back = s.screen('K1');

    expect([frozen, app.bound(), back.shown(), app.got.filter((m) => m.type === 'rejoined')]).toEqual([[], ['K1'], 'Vers 1', rejoined]);
  });

  it('switches the screen on again when it blinked twice, the second time while its presenter was away', () => {
    const s = server();
    s.screen('K1').close();
    const before = s.connect('anna', showing('S1', 'Vers 1', ['K1']));
    s.pass(SCREEN_GRACE_MS);
    s.report(before, showing('S1', 'Vers 1', [])); // its window heard that the screen is off, and switched it off too
    s.drop(before);
    s.screen('K1').close();
    s.pass(SCREEN_GRACE_MS + 5_000);

    const tv = s.screen('K1');
    const anna = s.connect('anna', showing('S1', 'Vers 2', []));

    expect([anna.bound(), tv.shown(), anna.got.filter((m) => m.type === 'rejoined')]).toEqual([['K1'], 'Vers 2', rejoined]);
  });
});

describe('live hub: the count of changes a restarted server remembers (LIVE-R47, issue 181)', () => {
  const at = (rev: number) => ({ pointer: { itemId: 'I1', partIndex: 0, black: false, overlayId: null, rev } });

  it('does not stand in the way of a window that counts from fewer, with another tab of it back before', () => {
    const s = server();
    const tv = s.screen('K1');
    s.connect('anna', showing('S1', 'Vers 9', ['K1'], at(9)));
    s.restart();
    s.connect('anna'); // a tab that presents nothing
    const back = s.screen('K1');

    s.connect('anna', showing('S1', 'Vers 2', ['K1'], at(2)));

    expect([tv.shown(), back.all()]).toEqual(['Vers 9', ['Vers 9', 'Vers 2']]);
  });
});

describe('live hub: a presentation stopped while its window was without the server (LIVE-R50)', () => {
  // Which window ends it, and when it must not: apps/desktop/test/live-windows.test.ts.
  it('ends as the window is back after a restart, and the screen no longer shows it', () => {
    const s = restarted();
    const tv = s.screen('K1');

    const anna = s.connect('anna');
    s.hub().message(anna, JSON.stringify({ type: 'end', sessionId: 'S1' }));

    expect([anna.list.sessions, tv.all(), s.screen('K1').shown()]).toEqual([[], ['Vers 1', 'black'], 'name']);
  });
});
