// Which new features a server has on (docs/new-features.md), with made-up names: by its setting, and for the Worker by
// the setting each environment's own wrangler config gives it.
import { experimental_readRawConfig } from 'wrangler';
import { describe, expect, it } from 'vitest';
import { newFeaturesOn, type AuthState, type NewFeatureList } from '@gp/core';
import { nodeGlobalSql, openSqlite } from '@gp/server/node';
import { Accounts } from '../src/global/index.ts';
import { api, startAdapter, type AdapterName } from './harness.ts';

const adapters = (process.env.SYNC_ADAPTERS ?? 'node,node-sqlite,workers').split(',').filter((a) => a !== 'remote') as AdapterName[];

const list: NewFeatureList = { singingFish: { title: { sv: 'Sjungande fisk', en: 'Singing fish' }, issue: 1, added: '2027-01-02' } };

/** The new features a server started with `setting` says are on, asked at `path` by someone not signed in. */
async function featuresOf(adapter: AdapterName, setting: string | undefined, path = '/api/auth/state') {
  const h = await startAdapter(adapter, { newFeatures: { setting, list } });
  try {
    return (await api<AuthState>(h, 'GET', path)).body.newFeatures;
  } finally {
    await h.close();
  }
}

describe.each(adapters)('%s adapter, the new features', (adapter) => {
  it('are on where the setting is on', async () => {
    expect(await featuresOf(adapter, 'on')).toEqual(['singingFish']);
  });

  it.each([undefined, '', 'off', 'true'])('are off where the setting is %j', async (setting) => {
    expect(await featuresOf(adapter, setting)).toEqual([]);
  });

  it("are not turned on by the request's address", async () => {
    expect(await featuresOf(adapter, undefined, '/api/auth/state?newFeatures=on&NEW_FEATURES=on&singingFish=1')).toEqual([]);
  });
});

describe('the new features for a person in an organisation', () => {
  const who = { orgId: 'org1', userId: 'anna' };
  /** The service every server and object asks, on a server with the setting `setting`. */
  const accounts = (setting?: string) => new Accounts(nodeGlobalSql(openSqlite(':memory:', 'node:sqlite')), { newFeatures: newFeaturesOn(setting, list) as ReadonlySet<never> });

  it('are those on for everyone', async () => {
    expect([...(await accounts('on').newFeaturesFor(who))]).toEqual(['singingFish']);
  });

  it('are asked for with the organisation alone for a guest or a kiosk', async () => {
    expect([...(await accounts('on').newFeaturesFor({ orgId: 'org1' }))]).toEqual(['singingFish']);
  });

  it('are none where the setting is missing', async () => {
    expect([...(await accounts().newFeaturesFor(who))]).toEqual([]);
  });
});

/** `NEW_FEATURES` in the [vars] of an environment's wrangler config, as wrangler reads it. */
const settingIn = (config: string) =>
  experimental_readRawConfig({ config: new URL(`../${config}`, import.meta.url).pathname }).rawConfig.vars?.NEW_FEATURES as string | undefined;

describe("the environments' own settings", () => {
  const worker = adapters.includes('workers') ? 'workers' : 'node';

  it("has the new features on with the test environment's config", async () => {
    expect(await featuresOf(worker, settingIn('wrangler.apptest.toml'))).toEqual(['singingFish']);
  });

  it.each(['wrangler.app.toml', 'wrangler.staging.toml', 'wrangler.toml'])('has them off with %s', async (config) => {
    expect(await featuresOf(worker, settingIn(config))).toEqual([]);
  });
});
