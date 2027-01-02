// A guest at a kiosk (spec 04 LIVE-R64, spec 01 PERM-R12): what is planned in the kiosk's room now, and the rows a
// guest's pull gets. The differential test holds the rows and the live page's views together: if a view starts reading
// a table the rows leave out, a guest's slides go empty on a Sunday, and this test fails first.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { MutatorCtx } from '@gp/core';
import { Core, runMutation, type Rows } from '../../src/core.ts';
import { blankPage } from '../../src/custom-slides.ts';
import { guestRows, PLANNED_HERE_SQL, plannedHere, plannedHereParams } from '../../src/kiosk-guest.ts';

const ZONE = 'Europe/Stockholm';
/** An instant by Stockholm's wall clock in December (UTC+1). */
const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+01:00`);
const event = (id: string, date: string, time: string | null, end: { date?: string; time?: string } = {}) => ({
  id,
  title: id,
  date,
  time,
  end_date: end.date ?? null,
  end_time: end.time ?? null,
  presentation_id: `P-${id}`,
  presentation_name: `P ${id}`,
});

describe('what is planned here now (LIVE-R64)', () => {
  const service = event('Gudstjänst', '2026-12-20', '11:00', { time: '12:00' });

  it('opens 2 hours before the start, for the rehearsal', () => {
    const planned = plannedHere([service], ZONE, at('2026-12-20', '09:00'));

    expect(planned?.presentationId).toBe('P-Gudstjänst');
  });

  it('tells its end time and when it starts, for the guest page to say it starts soon', () => {
    const planned = plannedHere([service], ZONE, at('2026-12-20', '09:00'));

    expect([planned?.endTime, planned?.startsAt]).toEqual(['12:00', at('2026-12-20', '11:00')]);
  });

  it('is nothing earlier than 2 hours before the start', () => {
    const planned = plannedHere([service], ZONE, at('2026-12-20', '08:30'));

    expect(planned).toBeNull();
  });

  it('is nothing once the event has ended', () => {
    const planned = plannedHere([service], ZONE, at('2026-12-20', '12:30'));

    expect(planned).toBeNull();
  });

  it('runs 3 hours from the start when the event has no end', () => {
    const open = event('Kväll', '2026-12-20', '18:00');

    const planned = [at('2026-12-20', '20:59'), at('2026-12-20', '21:00')].map((t) => plannedHere([open], ZONE, t)?.eventId ?? null);

    expect(planned).toEqual(['Kväll', null]);
  });

  it('is the whole day for an event with no time', () => {
    const allDay = event('Läger', '2026-12-20', null);

    const planned = [at('2026-12-20', '23:30'), at('2026-12-21', '00:30')].map((t) => plannedHere([allDay], ZONE, t)?.eventId ?? null);

    expect(planned).toEqual(['Läger', null]);
  });

  it('of two at once, is the one whose start is nearest', () => {
    const late = event('Ungdom', '2026-12-20', '12:30', { time: '14:00' });

    const planned = plannedHere([service, late], ZONE, at('2026-12-20', '11:50'));

    expect(planned?.eventId).toBe('Ungdom');
  });

  it("counts by the church's wall clock in its time zone", () => {
    const planned = plannedHere([service], 'America/Chicago', at('2026-12-20', '11:30'));

    expect(planned).toBeNull();
  });

  it('asks for the days around now, so an event across midnight counts', () => {
    const params = plannedHereParams('R', ZONE, at('2026-12-20', '00:30'));

    expect(params).toEqual(['R', '2026-12-19', '2026-12-21']);
  });
});

const ctx: MutatorCtx = { userId: 'u', role: 'admin', now: 1_800_000_000_000 };
const hash = (c: string) => c.repeat(64);
const textPage = (text: string) => ({ ...blankPage(), elements: [{ id: 't', kind: 'text', x: 0, y: 0, w: 800, h: 160, text, size: 96, bold: false, italic: false, align: 'center', color: null }] });

/** A church in memory with presentation P of every kind of item, and Q with a song of its own. */
async function church() {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[]) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  const core = new Core();
  core.runSync('migrateOrgSchema', rows);
  const now = ctx.now!;
  // The blobs uploaded first, as a device's adds need (MEDIA-R6).
  for (const c of ['a', 'b', 'c', 'd', 'e', 'f', '1', '2', '3', '4']) db.prepare('INSERT INTO media_blobs (hash, content_type, size, received_at) VALUES (?, ?, 10, 1)').run(hash(c), 'image/jpeg');
  for (const [name, a] of [
    ['createSong', { id: 'S', name: 'Psalm' }],
    ['addSongPart', { id: 'SP', songId: 'S', labelText: 'Vers', content: 'Härlig är jorden' }],
    ['setPartTranslation', { partId: 'SP', lang: 'uk', content: 'Переклад', sourceText: 'Härlig är jorden' }],
    ['addTranslationLanguage', { lang: 'uk' }],
    ['createArrangement', { id: 'A', songId: 'S', partIds: ['SP'] }],
    ['createSong', { id: 'S2', name: 'Annan' }],
    ['addSongPart', { id: 'S2P', songId: 'S2', labelText: null, content: 'Hemlig' }],
    ['addImage', { id: 'IM1', fileName: 'a.jpg', contentType: 'image/jpeg', fullHash: hash('a'), thumbHash: hash('b'), width: 10, height: 10, createdAt: now }],
    ['addImage', { id: 'IM2', fileName: 'b.jpg', contentType: 'image/jpeg', fullHash: hash('c'), thumbHash: hash('d'), width: 10, height: 10, createdAt: now }],
    ['addImage', { id: 'IMX', fileName: 'x.jpg', contentType: 'image/jpeg', fullHash: hash('e'), thumbHash: hash('f'), width: 10, height: 10, createdAt: now }],
    ['addAudio', { id: 'AU', fileName: 'a.mp3', contentType: 'audio/mpeg', hash: hash('1'), size: 10, createdAt: now }],
    ['addVideo', { id: 'V', fileName: 'v.mp4', contentType: 'video/mp4', codec: 'h264', hash: hash('2'), size: 10, duration: 5, width: 16, height: 9, stillHash: hash('3'), thumbHash: hash('4'), createdAt: now }],
    ['createCustomSlide', { id: 'CS', name: 'Välkommen', pages: [textPage('Välkommen')], at: now }],
    ['createOverlay', { id: 'O', title: 'Namnskylt', page: textPage('Anna'), at: now }],
    ['setTextTranslation', { kind: 'slide', ownerId: 'CS', elementId: 't', lang: 'uk', content: 'Переклад', sourceText: 'Välkommen' }],
    ['setTextTranslation', { kind: 'overlay', ownerId: 'O', elementId: 't', lang: 'uk', content: 'Переклад', sourceText: 'Anna' }],
    ['createPresentation', { id: 'P', name: 'Söndag' }],
    ['addSongToPresentation', { itemId: 'I1', presentationId: 'P', songId: 'S', arrangementId: 'A' }],
    ['addBibleToPresentation', { itemId: 'I2', presentationId: 'P', bibleId: 'B', translation: 'SFB', verses: [{ b: 'JHN', c: 3, v: 16, t: 'Så älskade Gud världen' }] }],
    ['addImageToPresentation', { itemId: 'I3', presentationId: 'P', imageIds: ['IM1', 'IM2'] }],
    ['addAudioToPresentation', { itemId: 'I4', presentationId: 'P', audioId: 'AU' }],
    ['addCustomSlideToPresentation', { itemId: 'I5', presentationId: 'P', slideId: 'CS' }],
    ['addVideoToPresentation', { itemId: 'I6', presentationId: 'P', videoId: 'V' }],
    ['setItemOverlay', { itemId: 'I1', overlayId: 'O' }],
    ['createPresentation', { id: 'Q', name: 'Annan' }],
    ['addSongToPresentation', { itemId: 'J1', presentationId: 'Q', songId: 'S2' }],
    ['addImageToPresentation', { itemId: 'J2', presentationId: 'Q', imageId: 'IMX' }],
  ] as const)
    await runMutation({ core, rows }, name, a, ctx);
  db.exec(`INSERT INTO org_settings (id, value) VALUES ('ccliCollection', 'true'), ('rentals', 'on'), ('remoteControl', 'always')`);
  return { db, core, rows };
}

/** A database holding only `tables`' rows, as a guest's phone holds them after its pull. */
function guestDb(core: Core, tables: [string, Record<string, unknown>[]][]) {
  const db = new DatabaseSync(':memory:');
  const rows = (sql: string, params: unknown[]) => {
    const st = db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...(params as never[])) as unknown as Rows;
  };
  core.runSync('migrateOrgSchema', rows);
  for (const [table, list] of tables) {
    for (const r of list) {
      const cols = Object.keys(r);
      db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...(Object.values(r) as never[]));
    }
  }
  return rows;
}

const objects = (db: DatabaseSync) => (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[];

describe("a guest's rows (PERM-R12)", () => {
  it('give presentationPageView the same answer as the whole database', async () => {
    const { db, core, rows } = await church();
    const guest = guestDb(core, guestRows(objects(db), 'P').rows);

    const view = (r: typeof rows) => core.view('presentationPageView', { id: 'P' }, async (sql, p) => r(sql, p));

    expect(await view(guest)).toEqual(await view(rows));
  });

  it('give liveSlideView the same slide of every item and part as the whole database', async () => {
    const { db, core, rows } = await church();
    const guest = guestDb(core, guestRows(objects(db), 'P').rows);
    const slide = (r: typeof rows, itemId: string, partIndex: number) =>
      core.view('liveSlideView', { presentationId: 'P', itemId, partIndex, overlayId: 'O' }, async (sql, p) => r(sql, p));
    const shown = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'].flatMap((id) => [0, 1].map((part) => [id, part] as const));

    const whole = await Promise.all(shown.map(([id, part]) => slide(rows, id, part)));
    const theirs = await Promise.all(shown.map(([id, part]) => slide(guest, id, part)));

    expect(whole.filter((s) => (s as { slide: unknown }).slide !== null)).toHaveLength(7); // a slide of each item, two of the pictures
    expect(theirs).toEqual(whole);
  });

  it("leave out another presentation's song and picture", async () => {
    const { db } = await church();

    const { rows, hashes } = guestRows(objects(db), 'P');

    const ids = Object.fromEntries(rows.map(([t, list]) => [t, list.map((r) => r.id)]));
    expect([ids.presentations, ids.songs, ids.images, hashes.has(hash('e'))]).toEqual([['P'], ['S'], ['IM1', 'IM2'], false]);
  });

  it('give the theme, remote control and the time zone of the settings, not CCLI or rentals', async () => {
    const { db } = await church();

    const { rows } = guestRows(objects(db), 'P');

    expect(rows.find(([t]) => t === 'org_settings')![1].map((r) => r.id)).toEqual(['remoteControl']);
  });

  it('leave out every translation and the languages, which the kiosk sends itself', async () => {
    const { db } = await church();

    const { rows } = guestRows(objects(db), 'P');

    expect([rows.some(([t]) => t === 'song_part_translations' || t === 'text_translations'), JSON.stringify(rows).includes('Переклад'), JSON.stringify(rows).includes('translationLanguages')]).toEqual([false, false, false]);
  });

  it('name the blobs the presentation shows, which the guest may fetch', async () => {
    const { db } = await church();

    const { hashes } = guestRows(objects(db), 'P');

    expect([hash('a'), hash('b'), hash('c'), hash('d'), hash('1'), hash('2'), hash('3'), hash('4')].every((h) => hashes.has(h))).toBe(true);
  });

  it('are none for a presentation in the trash', async () => {
    const { db, core, rows } = await church();
    await runMutation({ core, rows }, 'trashPresentation', { id: 'P', at: 1 }, ctx);

    const r = guestRows(objects(db), 'P');

    expect(r.rows.filter(([t]) => t === 'presentations' || t === 'presentation_items').map(([, l]) => l.length)).toEqual([0, 0]);
  });
});

describe('PLANNED_HERE_SQL', () => {
  it("finds an event that takes the room and has a presentation, not another room's or one in the trash", async () => {
    const { db, core, rows } = await church();
    const run = (name: string, a: unknown) => runMutation({ core, rows }, name, a, ctx);
    await run('createRoom', { id: 'R', name: 'Kyrksal', at: 1 });
    await run('createRoom', { id: 'R2', name: 'Källaren', at: 1 });
    await run('createEvent', { id: 'E1', title: 'Gudstjänst', date: '2026-12-20', time: '11:00', at: 1 });
    await run('linkEventPresentation', { eventId: 'E1', presentationId: 'P', at: 1 });
    await run('setEventRooms', { eventId: 'E1', roomIds: ['R'], at: 1 });
    await run('createEvent', { id: 'E2', title: 'Annat rum', date: '2026-12-20', time: '11:00', at: 1 });
    await run('linkEventPresentation', { eventId: 'E2', presentationId: 'Q', at: 1 });
    await run('setEventRooms', { eventId: 'E2', roomIds: ['R2'], at: 1 });

    const found = objects(db)(PLANNED_HERE_SQL, plannedHereParams('R', ZONE, at('2026-12-20', '10:15')));

    expect(plannedHere(found, ZONE, at('2026-12-20', '10:15'))).toEqual({
      eventId: 'E1',
      title: 'Gudstjänst',
      date: '2026-12-20',
      time: '11:00',
      endTime: null,
      startsAt: at('2026-12-20', '11:00'),
      presentationId: 'P',
      presentationName: 'Gudstjänst', // linking names the presentation after its event
    });
  });
});
