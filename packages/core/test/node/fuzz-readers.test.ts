// The readers of what comes from outside, fuzzed (docs/robustness-testing.md, step 2): any bytes or text, and valid
// files damaged, are read or refused as the reader means to, within a second, never with a TypeError or a RangeError.
import { deflateRawSync } from 'node:zlib';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { inflate } from '../../src/inflate.ts';
import { NotACalendarError, readIcs } from '../../src/ics-read.ts';
import { eventsFromIcs } from '../../src/ics-events.ts';
import { readSubscription } from '../../src/subscriptions.ts';
import { makeZip, readZip, zipEntryBytes } from '../../src/zip.ts';
import { readSheet } from '../../src/sheet.ts';
import { readStoredJson } from '../../src/stored-json.ts';
import { parseLegacyJson } from '../../src/views/files-json.ts';
import { proPresenterSong } from '../../src/views/files-propresenter.ts';
import { importZip } from '../../src/views/files-bible-import.ts';
import { upgradeLegacyRows } from '../../src/views/files-legacy.ts';
import { LEGACY_FORMATS_READ, LEGACY_TABLES } from '../../src/legacy.ts';
import { sniffAudio, sniffMedia, sniffStoredImage } from '../../src/media.ts';
import { sniffVideoContainer } from '../../src/video.ts';
import { bytesLike, damaged, readsOrRefuses, REPLAY, RUNS } from './fuzz.ts';
import { pro } from './pro-fixture.ts';

const opts = { numRuns: RUNS, ...REPLAY };
const enc = new TextEncoder();

/** A zip that is whole, of one file whose text is damaged: past the zip, to the reader of what is in it. */
const zipOfDamaged = (name: string, text: string) => damaged(enc.encode(text), 12).map((data) => makeZip([{ name, data }]));

describe('inflate, fuzzed', () => {
  it('gives back what zlib deflated, at any level', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 4096 }), fc.integer({ min: 0, max: 9 }), (bytes, level) => {
        expect(inflate(deflateRawSync(bytes, { level }))).toEqual(bytes);
      }),
      opts,
    );
  });

  it('reads or refuses damaged DEFLATE data, and never gives more than its most', async () => {
    const valid = deflateRawSync(enc.encode('Härlig är jorden, härlig är Guds himmel. '.repeat(40)));
    await fc.assert(
      fc.property(bytesLike(valid), (bytes) => {
        let out: Uint8Array | undefined;
        readsOrRefuses(() => (out = inflate(bytes, 64 * 1024)), [Error]);
        expect(out?.length ?? 0).toBeLessThanOrEqual(64 * 1024);
      }),
      opts,
    );
  });
});

describe('zips, fuzzed', () => {
  const files = fc.uniqueArray(fc.record({ name: fc.stringMatching(/^[a-z][a-z0-9/._-]{0,20}$/), data: fc.uint8Array({ maxLength: 300 }) }), { selector: (f) => f.name, maxLength: 5 });

  it('reads back the files a zip it made holds', async () => {
    await fc.assert(
      fc.property(files, (fs) => {
        const zip = makeZip(fs);
        expect(readZip(zip).map((e) => [e.name, [...zipEntryBytes(zip, e)]])).toEqual(fs.map((f) => [f.name, [...f.data]]));
      }),
      opts,
    );
  });

  it('reads or refuses a damaged zip and each entry in it', async () => {
    const valid = makeZip([{ name: 'a.txt', data: enc.encode('Psalm 23') }, { name: 'b/c.usx', data: enc.encode('<usx/>') }]);
    await fc.assert(fc.property(bytesLike(valid), (bytes) => readsOrRefuses(() => readZip(bytes).map((e) => zipEntryBytes(bytes, e)))), opts);
  });

  it('reads or refuses a damaged translation zip', async () => {
    const usx = '<usx version="3.0"><book code="JHN"/><chapter number="3"/><verse number="16"/>Ty så älskade Gud världen</usx>';
    const valid = makeZip([{ name: 'USX_1/JHN.usx', data: enc.encode(usx) }]);
    await fc.assert(fc.property(fc.oneof(bytesLike(valid), zipOfDamaged('USX_1/JHN.usx', usx)), (bytes) => readsOrRefuses(() => importZip(bytes))), opts);
  });
});

describe('spreadsheets, fuzzed', () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Datum</t></is></c><c r="B1" s="1"><v>46000</v></c></row></sheetData></worksheet>';
  const xlsx = makeZip([{ name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) }]);

  it('reads or refuses a damaged .xlsx', async () => {
    const parts = fc.oneof(bytesLike(xlsx), zipOfDamaged('xl/worksheets/sheet1.xml', sheet));
    await fc.assert(fc.property(parts, (bytes) => readsOrRefuses(() => readSheet(bytes))), opts);
  });

  it('reads any text as CSV rows', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (text) => readsOrRefuses(() => readSheet(enc.encode(text)))), opts);
  });
});

describe('calendar files, fuzzed', () => {
  // Lines a calendar has, some of them odd: a repeat without end, an interval of 0, a date that is none, a fold.
  const line = fc.oneof(
    fc.constantFrom(
      'BEGIN:VCALENDAR', 'END:VCALENDAR', 'BEGIN:VEVENT', 'END:VEVENT', 'BEGIN:VTIMEZONE', 'END:VTIMEZONE', 'UID:a', 'UID:b',
      'SUMMARY:Gudstjänst', 'SUMMARY:Jul\\, igen', 'DTSTART:20261224T100000Z', 'DTSTART;TZID=Europe/Stockholm:20261220T110000',
      'DTSTART;VALUE=DATE:20261225', 'DTSTART:2026', 'DTSTART;TZID=Mars/Olympus:20261220T110000', 'DTEND:20261224T090000Z',
      'DURATION:PT1H30M', 'DURATION:P400W', 'DURATION:-P1D', 'RRULE:FREQ=DAILY', 'RRULE:FREQ=WEEKLY;INTERVAL=0',
      'RRULE:FREQ=MONTHLY;BYDAY=-1SU;COUNT=999999', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', 'RRULE:FREQ=SECONDLY',
      'RRULE:FREQ=WEEKLY;UNTIL=20261201T000000Z', 'EXDATE:20261227T100000Z,20270103T100000Z', 'RECURRENCE-ID:20261227T100000Z',
      'LOCATION:Kyrkan', ' fortsättning', 'X-WR-CALNAME:Helgdagar',
    ),
    fc.string({ maxLength: 40 }),
  );
  const ics = fc.tuple(fc.array(line, { maxLength: 30 }), fc.constantFrom('\r\n', '\n', '\r')).map(([ls, eol]) => ls.join(eol));
  const day = { today: '2026-12-13', zone: 'Europe/Stockholm' };

  it('reads any text as a calendar or as none', async () => {
    await fc.assert(fc.property(ics, (text) => readsOrRefuses(() => readIcs(text), [NotACalendarError])), opts);
  });

  it('turns any calendar text into events from today, or refuses it, within a second', async () => {
    await fc.assert(fc.property(ics, (text) => readsOrRefuses(() => eventsFromIcs(text, day), [NotACalendarError])), opts);
  });

  it('reads any subscription text without throwing', async () => {
    await fc.assert(fc.property(ics, (text) => readsOrRefuses(() => readSubscription(text, day))), opts);
  });
});

describe('JSON and song files, fuzzed', () => {
  const json = fc.oneof(fc.json({ maxDepth: 4 }), fc.string({ unit: 'binary', maxLength: 100 }));

  it('reads any text as stored JSON or as nothing', async () => {
    await fc.assert(fc.property(json, (text) => readsOrRefuses(() => readStoredJson(text))), opts);
  });

  it('reads any text as a 1.x export or as nothing', async () => {
    await fc.assert(fc.property(json, (text) => readsOrRefuses(() => parseLegacyJson(text))), opts);
  });

  it("upgrades any export's rows, or refuses them", async () => {
    const table = fc.dictionary(fc.constantFrom(...LEGACY_TABLES, 'slide_decks'), fc.array(fc.dictionary(fc.string({ maxLength: 12 }), fc.jsonValue({ maxDepth: 2 })), { maxLength: 3 }));
    await fc.assert(fc.property(fc.constantFrom(...LEGACY_FORMATS_READ), fc.oneof(table, fc.jsonValue({ maxDepth: 3 })), (format, rows) => readsOrRefuses(() => upgradeLegacyRows(format, rows))), opts);
  });

  it('reads a damaged ProPresenter file as a song or as none', async () => {
    const valid = pro({ name: 'Amazing Grace', groups: [{ id: 'v1', name: 'Verse 1', slides: ['Amazing grace, how sweet the sound'] }], arrangements: [{ name: 'Normal', groups: ['v1'] }] });
    await fc.assert(fc.property(bytesLike(valid), (bytes) => readsOrRefuses(() => proPresenterSong(bytes, 'a.pro'))), opts);
  });

  it('sniffs any bytes as a file type or as none', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => readsOrRefuses(() => [sniffAudio(bytes), sniffMedia(bytes), sniffStoredImage(bytes), sniffVideoContainer(bytes)])),
      opts,
    );
  });
});
