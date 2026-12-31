// The demo's Bibles (docs/demo.md): two public-domain translations, the same seven books of each (sv1917.mjs's
// BOOKS), made into zips the app's Bible import reads, in demo/bibles/ (kept out of git) before the demo's build, which
// serves them as bibles/<file>. Their sources are fetched once into demo/sources/. GP_DEMO_DIR names another directory
// than demo/, with sources of its own: the e2e test's made-up ones (e2e/demo-sources.ts), where nothing is fetched.
// - The World English Bible from eBible.org: "The World English Bible is in the Public Domain" (its copr.htm); its
//   name is eBible.org's trademark, and its text is imported unchanged.
// - Svenska 1917 from Språkbanken's corpus bibel1917 (CC BY 4.0, which asks to name Språkbanken; docs/demo.md),
//   unpacked with bzip2 and put back together as text by sv1917.mjs.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { Crc32, readZip, zipEnd, zipEntry, zipEntryBytes } from '@gp/core';
import { BOOKS, readBooks, usfm } from './sv1917.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEMO = process.env.GP_DEMO_DIR || join(HERE, '..', 'demo');
const SOURCES = join(DEMO, 'sources');
const OUT = join(DEMO, 'bibles');
const CODES = [...BOOKS.values()];
const encode = (s) => new TextEncoder().encode(s);

/** A source, fetched once: its bytes, checked to start as such a file does. */
async function source(url, magic) {
  const file = join(SOURCES, url.slice(url.lastIndexOf('/') + 1));
  if (!existsSync(file) || !readFileSync(file).subarray(0, magic.length).equals(Buffer.from(magic))) {
    if (process.env.GP_DEMO_DIR) throw new Error(`${file}: missing, or not a ${magic} file`);
    const res = await fetch(url);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!res.ok || !bytes.subarray(0, magic.length).equals(Buffer.from(magic))) throw new Error(`${url}: ${res.status}, not a ${magic} file`);
    writeFileSync(file, bytes);
  }
  return file;
}

/**
 * A zip of the files, each DEFLATEd: the core's headers (it writes stored entries, and reads both) with the method,
 * 8, and the packed size put in, in the local header at 8 and 18, in the central one at 10 and 20.
 */
function deflatedZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const packed = deflateRawSync(f.data, { level: 9 });
    const e = zipEntry(f.name, new Crc32().update(f.data).value(), f.data.length, offset);
    for (const [h, at] of [[e.local, 8], [e.central, 10]]) {
      new DataView(h.buffer).setUint16(at, 8, true);
      new DataView(h.buffer).setUint32(at + 10, packed.length, true);
    }
    parts.push(e.local, packed);
    central.push(e.central);
    offset += e.local.length + packed.length;
  }
  return Buffer.concat([...parts, ...central, zipEnd(files.length, central.reduce((n, c) => n + c.length, 0), offset)]);
}

/** A zip of demo/bibles/, made again only when this script or its source is newer. */
async function make(name, from, build) {
  const file = join(OUT, name);
  const newest = Math.max(statSync(from).mtimeMs, ...['demo-bibles.mjs', 'sv1917.mjs'].map((s) => statSync(join(HERE, s)).mtimeMs));
  if (existsSync(file) && statSync(file).mtimeMs > newest) return;
  const zip = deflatedZip(await build());
  writeFileSync(file, zip);
  process.stdout.write(`demo-bibles: ${file} (${zip.length} bytes)\n`);
}

mkdirSync(SOURCES, { recursive: true });
mkdirSync(OUT, { recursive: true });

// The World English Bible: its copr.htm (the import names it by its title, WEBC) and the books' USFM files.
const web = await source('https://ebible.org/Scriptures/eng-web_usfm.zip', 'PK');
await make('eng-web.zip', web, () => {
  const data = readFileSync(web);
  const kept = (name) => name === 'copr.htm' || CODES.some((code) => new RegExp(`^\\d+-${code}eng-web\\.usfm$`).test(name));
  return readZip(data)
    .filter((e) => kept(e.name))
    .map((e) => ({ name: e.name, data: zipEntryBytes(data, e) }));
});

// Svenska 1917: DBL metadata for its name, abbreviation and language, then the books as USFM.
const sv = await source('https://sprakbanken.se/nedladdningar/bibel1917.xml.bz2', 'BZh');
await make('sv1917.zip', sv, async () => {
  const bzip2 = spawn('bzip2', ['-dc', sv], { stdio: ['ignore', 'pipe', 'inherit'] });
  const books = await readBooks(createInterface({ input: bzip2.stdout }));
  const metadata =
    '<DBLMetadata><identification><name>Svenska 1917</name><abbreviation>SV1917</abbreviation></identification>' +
    '<language><iso>swe</iso></language></DBLMetadata>\n';
  return [{ name: 'metadata.xml', data: encode(metadata) }, ...CODES.map((code) => ({ name: `${code}.usfm`, data: encode(usfm(code, books.get(code))) }))];
});
