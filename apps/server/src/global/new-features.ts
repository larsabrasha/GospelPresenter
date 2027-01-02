// Whom the new features are on for (docs/new-features.md, "Choices").
import { safeError, type NewFeatureList, type NewFeatureName } from '@gp/core';
import type { Log } from '../server-log.ts';
import type { GlobalSql, Row } from './sql.ts';

export class NewFeatureService {
  /** Every feature this server has the code for: a choice for another name is kept, and does nothing. */
  private readonly names: NewFeatureName[];

  constructor(
    private readonly sql: GlobalSql,
    private readonly now: () => number,
    list: NewFeatureList,
    /** Those the server's setting has on: what counts for a feature nobody has made a choice for. */
    private readonly bySetting: ReadonlySet<NewFeatureName>,
    private readonly log: Log,
  ) {
    this.names = Object.keys(list) as NewFeatureName[];
  }

  /**
   * The features on now for everyone, for the organisation or for the user, whichever are given. A start time counts
   * from its own moment on, by the server's clock. None when the choices cannot be read, which is logged: the sign-in
   * page asks this too, and must open all the same.
   */
  async on(who: { orgId?: string; userId?: string }): Promise<ReadonlySet<NewFeatureName>> {
    if (!this.names.length) return new Set();
    const now = this.now();
    let rows: Row[];
    try {
      // A feature's own row, and of the others' choices only theirs, found by the table's key.
      rows = await this.sql.all(
        `SELECT feature, max(is_on) AS is_on FROM (
           SELECT feature, everyone = 1 AND everyone_from <= ? AS is_on FROM new_features
           UNION ALL
           SELECT feature, starts_at <= ? FROM new_feature_targets WHERE (kind = 'org' AND target_id = ?) OR (kind = 'user' AND target_id = ?)
         ) GROUP BY feature`,
        [now, now, who.orgId ?? null, who.userId ?? null],
      );
    } catch (e) {
      this.log({ event: 'new-features-failed', ...safeError(e) });
      return new Set();
    }
    const chosen = new Map(rows.map((r) => [r.feature, Number(r.is_on) === 1]));
    return new Set(this.names.filter((name) => chosen.get(name) ?? this.bySetting.has(name)));
  }
}
