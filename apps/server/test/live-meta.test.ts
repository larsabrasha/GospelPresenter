import { describe, expect, it } from 'vitest';
import type { WatchEvent } from '@gp/core';
import { tellMeta } from '../src/live-meta.ts';
import type { LiveStore } from '../src/live-tables.ts';
import type { OutputViewers } from '../src/live-viewers.ts';

describe('telling the open pages their languages again (LIVE-R80)', () => {
  it('reads them once, however many phones there are', () => {
    const queries: string[] = [];
    const told: WatchEvent[] = [];
    const query = (sql: string) => {
      queries.push(sql);
      return sql.includes('displays') ? [{ id: 'D1', name: 'Salen' }] : [{ id: 'translationLanguages', value: '["uk"]' }];
    };
    const phones = Array.from({ length: 50 }, () => ({ screen: false, viewer: { send: (e: WatchEvent) => told.push(e) } }));

    tellMeta({ query } as unknown as LiveStore, { of: () => phones } as unknown as OutputViewers, 'Provgården');

    // The languages, which Bible is chosen for each, and the outputs.
    expect([told.length, told[49], queries.length]).toEqual([50, { type: 'meta', orgName: 'Provgården', outputName: 'Salen', languages: { original: 'sv', translated: ['uk'] } }, 3]);
  });
});
