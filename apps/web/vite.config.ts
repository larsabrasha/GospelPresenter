import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Builds the service worker (sw/sw.ts) as `/sw.js`, a fixed name at the root
 * so its scope is the whole app, and writes into it the build's files and a
 * hash of their contents: a new build is a new worker, and so a new cache. The
 * same hash goes into index.html as `<meta name="gp-build">`, which a page
 * compares with the server's (src/newBuild.ts).
 */
function serviceWorker(): Plugin {
  const fileName = 'sw.js';
  return {
    name: 'gp-service-worker',
    apply: 'build',
    enforce: 'post',
    buildStart() {
      this.emitFile({ type: 'chunk', id: 'sw/sw.ts', fileName });
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files: string[] = [];
      for (const name of Object.keys(bundle).toSorted()) {
        const out = bundle[name]!;
        if (name === fileName || name.endsWith('.map')) continue;
        files.push(`/${name}`);
        hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
      }
      const sw = bundle[fileName];
      if (sw?.type !== 'chunk') throw new Error('the service worker was not built');
      if (!files.includes('/index.html')) throw new Error('the service worker would keep no index.html');
      const version = hash.digest('hex').slice(0, 16);
      const build = JSON.stringify({ version, files });
      if (!sw.code.includes('GP_BUILD')) throw new Error('the service worker has no GP_BUILD to fill in');
      sw.code = sw.code.replaceAll('GP_BUILD', `(${build})`);
      const index = bundle['index.html'];
      if (index?.type !== 'asset' || typeof index.source !== 'string' || !index.source.includes('</head>')) throw new Error('index.html has no <head> to mark');
      index.source = index.source.replace('</head>', `  <meta name="gp-build" content="${version}">\n  </head>`);
    },
  };
}

/**
 * The demo's own parts, in its build only (docs/demo.md): its Bibles (scripts/demo-bibles.mjs) as `bibles/<file>`, and
 * public/_headers' CSP as a meta tag, since GitHub Pages sends no headers of a site's. A meta CSP cannot hold
 * frame-ancestors (dropped), and the other headers there have no meta form but the referrer's.
 */
function demo(): Plugin {
  const dir = `${import.meta.dirname}/demo/bibles`;
  const csp = /Content-Security-Policy: (.*)/
    .exec(readFileSync(`${import.meta.dirname}/public/_headers`, 'utf8'))![1]!
    .split('; ')
    .filter((d) => !d.startsWith('frame-ancestors'))
    .join('; ');
  return {
    name: 'gp-demo',
    apply: () => process.env.VITE_GP_DEMO === '1',
    transformIndexHtml: (html) =>
      html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`),
    generateBundle() {
      for (const name of existsSync(dir) ? readdirSync(dir) : []) this.emitFile({ type: 'asset', fileName: `bibles/${name}`, source: readFileSync(`${dir}/${name}`) });
    },
  };
}

/**
 * The commit for the version on the sign-in page, seven characters; null when not known. A build takes it only
 * from GP_COMMIT, which a release build sets (and turbo hashes): read from git, a build cached by turbo would
 * show an old commit, and a rebuild per commit would give every device a new service worker. The dev server,
 * which turbo does not cache, asks git.
 */
function commit(command: 'build' | 'serve'): string | null {
  if (command === 'build') return process.env.GP_COMMIT?.trim().slice(0, 7) || null;
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), serviceWorker(), demo()],
  // GP_APP_SERVER: the phone app's default server, given when it is built (apps/web/src/server.ts); none for the browser.
  // GP_DEMO: the demo's build (`build:demo`, docs/demo.md), a constant so the real app's build drops its code.
  define: { GP_COMMIT: JSON.stringify(commit(command)), GP_APP_SERVER: JSON.stringify(process.env.GP_APP_SERVER ?? ''), GP_DEMO: JSON.stringify(process.env.VITE_GP_DEMO === '1') },
  // wa-sqlite and the WebP encoder load their own wasm; pre-bundling would break the URL.
  optimizeDeps: { exclude: ['@journeyapps/wa-sqlite', '@jsquash/webp'] },
  worker: { format: 'es' },
  build: { target: 'es2022' },
  server: {
    // `pnpm dev` talks to a server started with `pnpm --filter @gp/desktop serve` (port 8787).
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true }, '/cal': { target: 'http://127.0.0.1:8787' } },
  },
}));
