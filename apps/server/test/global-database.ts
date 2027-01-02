// An empty global database of each kind a server has (both SQLite drivers on Node, D1), for the tests of its tables and
// services without a server around them.
import type { D1Database } from '@cloudflare/workers-types';
import { Miniflare } from 'miniflare';
import { nodeGlobalSql, openSqlite } from '@gp/server/node';
import type { GlobalSql } from '../src/global/index.ts';
import { d1Sql } from '../src/worker-store.ts';
import type { AdapterName } from './harness.ts';

export async function emptyGlobal(name: AdapterName): Promise<{ sql: GlobalSql; close(): Promise<void> }> {
  if (name !== 'workers') {
    const file = openSqlite(':memory:', name === 'node' ? 'better-sqlite3' : 'node:sqlite');
    return { sql: nodeGlobalSql(file), close: async () => file.close() };
  }
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: 'global',
          compatibilityDate: '2026-08-01',
          manifest: { mainModule: 'worker.js', modulesRoot: '/', modules: { 'worker.js': { type: 'esm' as const, contents: 'export default {};' } } },
          env: { DB: { type: 'd1', id: 'global' } },
        },
      },
    ],
    enableDevRegistry: false,
  });
  return { sql: d1Sql((await mf.getD1Database('DB')) as unknown as D1Database), close: () => mf.dispose() };
}
