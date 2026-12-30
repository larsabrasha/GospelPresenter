// The shipped code writes no console.log: a leftover from debugging. What a program should say goes through its log,
// and nothing sensitive goes into that (Lars, 2026-12-30; docs/cloudflare.md, "Logs"): no error's own text, only words
// from the tables of safe-error.ts, which these tests hold to the code they are about.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILES, ROOT, type SourceFile } from './source.ts';

/** Command-line entry points: they print where the server listens, and the setup token. */
const PRINTS = new Set(['apps/desktop/src/serve.ts', 'apps/server/src/standalone.ts']);

const textOf = (f: SourceFile) => f.lines.join('\n');
const source = (path: string) => textOf(FILES.find((f) => f.path === path)!);
const shipped = (...pkgs: string[]) => FILES.filter((f) => f.kind === 'source' && pkgs.includes(f.pkg));

/** What is given to a log in `text`: each `log({ … })` and `console.warn(…)`, to its closing parenthesis. */
function logged(text: string): string[] {
  return [...text.matchAll(/\blog\(\{|\bconsole\.(?:warn|error)\(/g)].map((m) => {
    const start = text.indexOf('(', m.index);
    let depth = 0;
    for (let i = start; i < text.length; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')' && --depth === 0) return text.slice(start, i + 1);
    }
    return text.slice(start);
  });
}

/** An error made into text, or a part of a request that is. */
const FREE_TEXT = /\bString\((?:e|err|error|reason|cause)\)|\b(?:e|err|error|reason|cause)\.(?:message|stack)\b|\$\{(?:e|err|error)\}|\b[Uu]ser-?[Aa]gent\b(?!'\)\))|\buserId\b/;

/** The words of `path`'s routes that are fixed: no parameter, no wildcard. */
const fixedWords = (path: string) => path.split('/').filter((p) => p && !/[:*$]/.test(p));

describe('logging', () => {
  it('leaves no console.log in the shipped code', () => {
    const logs = FILES.filter((f) => f.kind === 'source' && !PRINTS.has(f.path)).flatMap((f) => f.lines.flatMap((line, i) => (/\bconsole\.log\(/.test(line) ? [`${f.path}:${i + 1}`] : [])));

    expect(logs).toEqual([]);
  });

  it('exempts only files that exist', () => {
    expect([...PRINTS].filter((path) => !FILES.some((f) => f.path === path))).toEqual([]);
  });

  it('writes no error\'s own text, no user and no browser as it says itself to the server\'s log', () => {
    const found = shipped('apps/server', 'packages/core', 'packages/sync').flatMap((f) => logged(textOf(f)).filter((l) => FREE_TEXT.test(l)).map((l) => `${f.path}: ${l}`));

    expect(found).toEqual([]);
  });

  it.each(["log({ event: 'x', error: String(e) })", "log({ event: 'x', error: err instanceof Error ? `${err.name}: ${err.message}` : '' })", "console.warn(JSON.stringify({ error: String(e) }))", "log({ event: 'x', userId: caller.ctx.userId })"])('finds one that would: %s', (line) => {
    expect(logged(line).filter((l) => FREE_TEXT.test(l))).toHaveLength(1);
  });

  it('knows every refusal of the core and the server by its code, so a log can name it', () => {
    const codes = shipped('apps/server', 'packages/core').flatMap((f) => [...textOf(f).matchAll(/\b(?:MutationError|refuse)\('([a-z-]+)'/g)].map((m) => m[1]!));
    const known = source('packages/core/src/safe-error.ts');

    expect([...new Set(codes)].filter((code) => !known.includes(`'${code}'`))).toEqual([]);
  });

  it('knows the words of every page\'s address, so a log can say which page', () => {
    const words = [...source('apps/web/src/ui/router.ts').matchAll(/\b(?:first|second|third|sub|id) === '([^']+)'/g)].map((m) => m[1]!);
    const known = source('packages/core/src/safe-error.ts');

    expect(words.length).toBeGreaterThan(40);
    expect(words.filter((w) => !known.includes(`'${w}'`))).toEqual([]);
  });

  it('knows the words of every address of the server, so a log can say which route', () => {
    // google.ts's are a fake Google's own, in the tests.
    const routes = shipped('apps/server').filter((f) => !f.path.endsWith('/google.ts')).flatMap((f) => [...textOf(f).matchAll(/'(\/(?:api|cal|internal|\.well-known)\/[^'\s]*)'|\$\{base\}(\/[^`$]+)`/g)].map((m) => (m[1] ?? m[2])!));
    const known = new Set(/const WORDS = new Set\(\s*`([^`]+)`/.exec(source('apps/server/src/server-error.ts'))![1]!.split(/\s+/));

    expect(routes.length).toBeGreaterThan(80);
    expect([...new Set(routes.flatMap(fixedWords))].filter((w) => !known.has(w))).toEqual([]);
  });

  /** The configurations that run code (`main`): the demo's is files only, and logs nothing. */
  const workers = ['apps/server', 'scripts/cf-trial']
    .flatMap((dir) => readdirSync(`${ROOT}/${dir}`).filter((name) => /^wrangler.*\.toml$/.test(name)).map((name) => ({ name, text: readFileSync(`${ROOT}/${dir}/${name}`, 'utf8') })))
    .filter((c) => /^main = /m.test(c.text));

  it('finds every Worker\'s configuration', () => {
    expect(workers.map((c) => c.name).toSorted()).toEqual(['wrangler.app.toml', 'wrangler.apptest.toml', 'wrangler.staging.toml', 'wrangler.toml', 'wrangler.trial.template.toml']);
  });

  it('keeps Cloudflare\'s own line per request, with its whole address, out of every Worker\'s log', () => {
    expect(workers.filter((c) => !/^\[observability\.logs\]\nenabled = true\ninvocation_logs = false$/m.test(c.text)).map((c) => c.name)).toEqual([]);
  });

  it('has Cloudflare remove the query from the request\'s own address, for every Worker', () => {
    expect(workers.filter((c) => !/^\[observability\]\nenabled = true\nredact_query_string = true$/m.test(c.text)).map((c) => c.name)).toEqual([]);
  });
});
