// A Superadmin's choices of whom the new features are on for (docs/new-features.md, "Choices"): reading them, and making
// and removing one at a time. What each means is new-features.ts's to say. Every change is written together with the
// feature's own row, without which the server's setting would count for everyone else, and with its line in the
// Superadmins' log, which has whom it was for by their id alone: a deleted account leaves no name there (ORG-R12).
import type { NewFeatureChange, NewFeatureChoiceRequest, NewFeatureChoices, NewFeatureDetail, NewFeatureKind, NewFeatureList, NewFeatureName, NewFeatureTarget, NewFeatureTargets } from '@gp/core';
import { newRowId } from '../crypto.ts';
import type { GlobalSql, Row } from './sql.ts';

/** How many of a feature's latest changes its page shows. */
const CHANGES = 5;

/** The log's word for each change, in `audit_log.action`. */
const ACTIONS = { on: 'new-feature-on', planned: 'new-feature-planned', off: 'new-feature-off' } as const;

/** Where the name of each kind of target is. */
const TABLE = { org: 'orgs', user: 'users' } as const;

const LOG = 'INSERT INTO audit_log (id, at, actor_id, action, target_id, org_id, detail)';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'sv');

export class NewFeatureChoiceService {
  constructor(
    private readonly sql: GlobalSql,
    private readonly now: () => number,
    private readonly list: NewFeatureList,
    /** Those the server's setting has on, while nobody has made a choice. */
    private readonly bySetting: ReadonlySet<NewFeatureName>,
  ) {}

  /** Whether this server has the code for the feature: only then can it be chosen. */
  knows(feature: string): boolean {
    return Object.hasOwn(this.list, feature);
  }

  /** Every feature in the list's order with its choices, and after them each other name that still has any. */
  async all(): Promise<NewFeatureChoices[]> {
    const [own, orgs, users, orgsOf] = await Promise.all([
      this.sql.all('SELECT feature, everyone, everyone_from FROM new_features ORDER BY feature'),
      this.sql.all("SELECT t.feature, t.starts_at, o.id, o.name FROM new_feature_targets t JOIN orgs o ON o.id = t.target_id WHERE t.kind = 'org'"),
      this.sql.all("SELECT t.feature, t.starts_at, u.id, u.name FROM new_feature_targets t JOIN users u ON u.id = t.target_id WHERE t.kind = 'user'"),
      this.orgsOfUsers("WHERE m.user_id IN (SELECT target_id FROM new_feature_targets WHERE kind = 'user')"),
    ]);
    const choicesOf = (id: string): NewFeatureChoices => {
      const row = own.find((r) => r.feature === id);
      const mine = (rows: Row[]) => rows.filter((r) => r.feature === id);
      const target = (r: Row): NewFeatureTarget => ({ id: String(r.id), name: String(r.name), startsAt: this.planned(r.starts_at) });
      return {
        id,
        feature: this.knows(id) ? this.list[id]! : null,
        everyone: row
          ? Number(row.everyone) === 1 ? { startsAt: this.planned(row.everyone_from), bySetting: false } : null
          : this.bySetting.has(id as NewFeatureName) ? { startsAt: null, bySetting: true } : null,
        orgs: mine(orgs).map(target).toSorted(byName),
        users: mine(users).map((r) => ({ ...target(r), orgs: orgsOf.get(String(r.id)) ?? [] })).toSorted(byName),
      };
    };
    const gone = [...new Set([...own, ...orgs, ...users].map((r) => String(r.feature)))].filter((id) => !this.knows(id)).toSorted().map(choicesOf);
    return [...Object.keys(this.list).map(choicesOf), ...gone.filter((f) => f.everyone || f.orgs.length || f.users.length)];
  }

  /** One of them, with its latest changes; null for a name that is neither in the list nor has any choice. */
  async one(feature: string): Promise<NewFeatureDetail | null> {
    const [features, changes] = await Promise.all([this.all(), this.changes(feature)]);
    const found = features.find((f) => f.id === feature);
    return found ? { ...found, changes } : null;
  }

  /** Every organisation and every user, by name: whom a feature can be turned on for. */
  async targets(): Promise<NewFeatureTargets> {
    const [orgs, users, orgsOf] = await Promise.all([this.sql.all('SELECT id, name FROM orgs'), this.sql.all('SELECT id, name FROM users'), this.orgsOfUsers()]);
    const named = (r: Row) => ({ id: String(r.id), name: String(r.name) });
    return { orgs: orgs.map(named).toSorted(byName), users: users.map((r) => ({ ...named(r), orgs: orgsOf.get(String(r.id)) ?? [] })).toSorted(byName) };
  }

  /** Makes one choice or changes when it starts; a time that has been is at once. False when whom it is for is not there. */
  async choose(actorId: string, feature: string, choice: NewFeatureChoiceRequest): Promise<boolean> {
    const now = this.now();
    const from = choice.startsAt === 'now' || choice.startsAt <= now ? 0 : choice.startsAt;
    const action = from ? ACTIONS.planned : ACTIONS.on;
    if (choice.kind === 'everyone') {
      await this.sql.batch([
        ['INSERT INTO new_features (feature, everyone, everyone_from) VALUES (?, 1, ?) ON CONFLICT (feature) DO UPDATE SET everyone = 1, everyone_from = excluded.everyone_from', [feature, from]],
        [`${LOG} VALUES (?, ?, ?, ?, NULL, NULL, ?)`, [newRowId(), now, actorId, action, detail(feature, 'everyone', from)]],
      ]);
      return true;
    }
    // Each only if the target is there still, so one deleted meanwhile leaves no choice, no row and no line behind.
    const there = `FROM ${TABLE[choice.kind]} WHERE id = ?`;
    const [, saved] = await this.sql.batch([
      [`INSERT INTO new_features (feature, everyone, everyone_from) SELECT ?, 0, 0 ${there} ON CONFLICT (feature) DO NOTHING`, [feature, choice.id]],
      [
        `INSERT INTO new_feature_targets (kind, target_id, feature, starts_at) SELECT ?, id, ?, ? ${there}
         ON CONFLICT (kind, target_id, feature) DO UPDATE SET starts_at = excluded.starts_at`,
        [choice.kind, feature, from, choice.id],
      ],
      [`${LOG} SELECT ?, ?, ?, ?, id, NULL, ? ${there}`, [newRowId(), now, actorId, action, detail(feature, choice.kind, from), choice.id]],
    ]);
    return saved === 1;
  }

  /** Takes one choice away. Everyone's leaves the feature's row, off, so the server's setting does not turn it on again. */
  async remove(actorId: string, feature: string, kind: NewFeatureKind, id: string | null): Promise<void> {
    if (kind === 'everyone') return void (await this.sql.batch([this.logEveryoneOff(actorId, feature), everyoneOff(feature)]));
    const target = 'kind = ? AND target_id = ? AND feature = ?';
    await this.sql.batch([this.logTargetsOff(actorId, feature, kind, target, [kind, id, feature]), [`DELETE FROM new_feature_targets WHERE ${target}`, [kind, id, feature]]]);
  }

  /** "Ta bort alla val": off for everyone. A name this server does not know leaves nothing behind. */
  async removeAll(actorId: string, feature: string): Promise<void> {
    await this.sql.batch([
      this.logTargetsOff(actorId, feature, 'user', "kind = 'user' AND feature = ?", [feature]),
      this.logTargetsOff(actorId, feature, 'org', "kind = 'org' AND feature = ?", [feature]),
      this.logEveryoneOff(actorId, feature),
      ['DELETE FROM new_feature_targets WHERE feature = ?', [feature]],
      this.knows(feature) ? everyoneOff(feature) : ['DELETE FROM new_features WHERE feature = ?', [feature]],
    ]);
  }

  /** A line for everyone's choice taken away, when there is one: saved, or the server's setting. */
  private logEveryoneOff(actorId: string, feature: string): [string, unknown[]] {
    const isOn = this.bySetting.has(feature as NewFeatureName)
      ? 'NOT EXISTS (SELECT 1 FROM new_features WHERE feature = ? AND everyone = 0)'
      : 'EXISTS (SELECT 1 FROM new_features WHERE feature = ? AND everyone = 1)';
    return [`${LOG} SELECT ?, ?, ?, ?, NULL, NULL, ? WHERE ${isOn}`, [newRowId(), this.now(), actorId, ACTIONS.off, detail(feature, 'everyone', 0), feature]];
  }

  /** A line for each of the targets `where` finds, before they go. */
  private logTargetsOff(actorId: string, feature: string, kind: 'org' | 'user', where: string, params: unknown[]): [string, unknown[]] {
    return [
      `${LOG} SELECT lower(hex(randomblob(16))), ?, ?, ?, target_id, NULL, ? FROM new_feature_targets WHERE ${where}`,
      [this.now(), actorId, ACTIONS.off, detail(feature, kind, 0), ...params],
    ];
  }

  /** The start of a choice still to come; null for one that is on. */
  private planned(from: unknown): number | null {
    return Number(from) > this.now() ? Number(from) : null;
  }

  /** The names of users' organisations, by the user's id; `where` narrows whose. */
  private async orgsOfUsers(where = ''): Promise<Map<string, string[]>> {
    const names = new Map<string, string[]>();
    for (const r of await this.sql.all(`SELECT m.user_id, o.name FROM memberships m JOIN orgs o ON o.id = m.org_id ${where} ORDER BY o.name COLLATE NOCASE, o.id`)) {
      const id = String(r.user_id);
      names.set(id, [...(names.get(id) ?? []), String(r.name)]);
    }
    return names;
  }

  /** The feature's latest changes, newest first. Another action's detail may be no JSON, so it is read only for these. */
  private async changes(feature: string): Promise<NewFeatureChange[]> {
    const rows = await this.sql.all(
      `SELECT a.at, a.action, a.detail, actor.name AS by_name, o.name AS org_name, u.name AS user_name FROM audit_log a
       LEFT JOIN users actor ON actor.id = a.actor_id LEFT JOIN orgs o ON o.id = a.target_id LEFT JOIN users u ON u.id = a.target_id
       WHERE CASE WHEN a.action IN (?, ?, ?) THEN json_extract(a.detail, '$.feature') END = ? ORDER BY a.at DESC, a.rowid DESC LIMIT ?`,
      [...Object.values(ACTIONS), feature, CHANGES],
    );
    return rows.map((r) => {
      const d = JSON.parse(String(r.detail)) as Detail;
      const what = (Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]).find((w) => ACTIONS[w] === r.action)!;
      const name = d.kind === 'everyone' ? null : d.kind === 'org' ? r.org_name : r.user_name;
      return { at: Number(r.at), by: textOrNull(r.by_name), what, kind: d.kind, name: textOrNull(name), startsAt: d.startsAt };
    });
  }
}

const textOrNull = (v: unknown) => (v == null ? null : String(v));

/** What the log's `detail` keeps of a change, as JSON. */
interface Detail {
  feature: string;
  kind: NewFeatureKind;
  startsAt: number | null;
}

const detail = (feature: string, kind: NewFeatureKind, from: number) => JSON.stringify({ feature, kind, startsAt: from || null } satisfies Detail);

/** The feature's own row, made or changed to off for everyone. */
const everyoneOff = (feature: string): [string, unknown[]] => [
  'INSERT INTO new_features (feature, everyone, everyone_from) VALUES (?, 0, 0) ON CONFLICT (feature) DO UPDATE SET everyone = 0, everyone_from = 0',
  [feature],
];
