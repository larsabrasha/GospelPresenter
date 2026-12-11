// The web app's manifest and icons (docs/lan-https-and-addresses.md, "Installing the web app"): a browser installs it
// only when the manifest parses and its icons load at the sizes it states.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const indexHtml = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');

interface Icon {
  src: string;
  sizes: string;
  type: string;
}
const manifest = JSON.parse(readFileSync(`${publicDir}manifest.json`, 'utf8')) as { display: string; start_url: string; icons: Icon[] };

/** A PNG's width and height, from its IHDR chunk, right after the 8-byte signature and the chunk's length and type. */
function pngSize(path: string): string {
  const bytes = readFileSync(path);
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

/** The icons index.html links (`icon` and `apple-touch-icon`), as their `href` and `sizes`. */
function linkedIcons(): { href: string; sizes: string }[] {
  return [...indexHtml.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"[^>]*sizes="([^"]+)"/g)].map((m) => ({ href: m[1]!, sizes: m[2]! }));
}

describe('the web app manifest', () => {
  it('is linked from index.html', () => {
    expect(indexHtml).toContain('<link rel="manifest" href="/manifest.json" />');
  });

  it('opens the app on its own at the start page', () => {
    expect([manifest.display, manifest.start_url]).toEqual(['standalone', '/']);
  });

  it('has a 192 and a 512 pixel icon, which Chrome needs to install', () => {
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  });

  it('names only icons that exist at the size it states', () => {
    const actual = manifest.icons.map((i) => ({ src: i.src, sizes: existsSync(publicDir + i.src) ? pngSize(publicDir + i.src) : 'missing' }));

    expect(actual).toEqual(manifest.icons.map((i) => ({ src: i.src, sizes: i.sizes })));
  });
});

describe("index.html's icons", () => {
  it('link only icons that exist at the size they state', () => {
    const icons = linkedIcons();

    expect(icons.length).toBeGreaterThan(0);
    expect(icons.map((i) => ({ ...i, actual: existsSync(publicDir + i.href) ? pngSize(publicDir + i.href) : 'missing' }))).toEqual(
      icons.map((i) => ({ ...i, actual: i.sizes })),
    );
  });
});
