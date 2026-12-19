// The demo's Bibles (docs/demo.md): public-domain translations from eBible.org, fetched once into demo/bibles/ (kept
// out of git) before the demo's build, which serves them as bibles/<file>. The World English Bible: "The World English
// Bible is in the Public Domain" (its copr.htm); its name is eBible.org's trademark, and the text is imported unchanged.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'demo', 'bibles');
const BIBLES = ['https://ebible.org/Scriptures/eng-web_usfm.zip'];

mkdirSync(DIR, { recursive: true });
for (const url of BIBLES) {
  const file = join(DIR, url.slice(url.lastIndexOf('/') + 1));
  if (existsSync(file) && readFileSync(file).subarray(0, 2).toString() === 'PK') continue;
  const res = await fetch(url);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!res.ok || bytes.subarray(0, 2).toString() !== 'PK') throw new Error(`${url}: ${res.status}, not a zip`);
  writeFileSync(file, bytes);
  process.stdout.write(`demo-bibles: ${file} (${bytes.length} bytes)\n`);
}
