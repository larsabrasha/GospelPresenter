// What the Worker logs when a TV's ask for its code (`POST /api/screen`) fails: the server's own line, as for every other
// route, never the error's text (docs/cloudflare.md, "Logs"). The Worker in this process, on a D1 that refuses one table.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GlobalSql } from '../src/global/index.ts';
import { nodeGlobalSql, openSqlite } from '../src/node.ts';
import type { Env } from '../src/worker-env.ts';
import worker from '../src/worker.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: Object }));

const TEXT = 'D1_ERROR: said by Markör';

/** `sql` as a D1 binding, as far as worker-store.ts uses one; a statement that names `screens` fails with TEXT. */
function d1(sql: GlobalSql): D1Database {
  const refuse = (text: string) => {
    if (/FROM screens\b/.test(text)) throw new Error(TEXT);
  };
  const prepare = (text: string) => ({
    text,
    params: [] as unknown[],
    bind(...params: unknown[]) {
      return { ...this, params };
    },
    async all() {
      refuse(text);
      return { results: await sql.all(text, this.params) };
    },
    async run() {
      refuse(text);
      return { meta: { changes: await sql.run(text, this.params) } };
    },
  });
  const batch = async (statements: { text: string; params: unknown[] }[]) => (await sql.batch(statements.map((s) => [s.text, s.params] as [string, unknown[]]))).map((changes) => ({ meta: { changes } }));
  return { prepare, batch } as unknown as D1Database;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a screen’s ask for its code that fails in the Worker', () => {
  it('is logged as the server’s own event, without the error’s text, and answered as text', async () => {
    const lines: unknown[] = [];
    for (const how of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, how).mockImplementation((...said: unknown[]) => void lines.push(...said.map((s) => (s instanceof Error ? s.stack : s))));
    const env = { DB: d1(nodeGlobalSql(openSqlite(':memory:', 'node:sqlite'))) } as Env;
    const ask = new Request('https://app.example.org/api/screen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });

    const res = await worker.fetch(ask, env);

    expect(String(lines)).not.toContain('Markör');
    expect(lines.map((l) => JSON.parse(String(l)) as unknown)).toEqual([{ event: 'server-error', method: 'POST', path: '/api/screen', error: 'Error', code: expect.any(String), at: expect.any(Array) }]);
    expect([res.status, await res.text()]).toEqual([500, 'Internal Server Error']); // no JSON: the TV asks again (Display.tsx)
  });
});
