// Whom the new features are on for (docs/new-features.md, "Choices").
import type { NewFeatureList, NewFeatureName } from '@gp/core';
import type { GlobalSql } from './sql.ts';

export class NewFeatureService {
  /** Every feature this server has the code for: a choice for another name is kept, and does nothing. */
  private readonly names: NewFeatureName[];

  constructor(
    private readonly sql: GlobalSql,
    private readonly now: () => number,
    list: NewFeatureList,
    /** Those the server's setting has on: what counts for a feature nobody has made a choice for. */
    private readonly bySetting: ReadonlySet<NewFeatureName>,
  ) {
    this.names = Object.keys(list) as NewFeatureName[];
  }

  /**
   * The features on now for everyone, for the organisation or for the user, whichever are given. A start time counts
   * from its own moment on, by the server's clock.
   */
  async on(who: { orgId?: string; userId?: string }): Promise<ReadonlySet<NewFeatureName>> {
    if (!this.names.length) return new Set();
    const now = this.now();
    const rows = await this.sql.all(
      `SELECT feature, max(is_on) AS is_on FROM (
         SELECT feature, everyone = 1 AND (everyone_from IS NULL OR everyone_from <= ?) AS is_on FROM new_features
         UNION ALL
         SELECT feature, (starts_at IS NULL OR starts_at <= ?) AND ((kind = 'org' AND target_id = ?) OR (kind = 'user' AND target_id = ?)) FROM new_feature_targets
       ) GROUP BY feature`,
      [now, now, who.orgId ?? null, who.userId ?? null],
    );
    const chosen = new Map(rows.map((r) => [r.feature, Number(r.is_on) === 1]));
    return new Set(this.names.filter((name) => chosen.get(name) ?? this.bySetting.has(name)));
  }
}
