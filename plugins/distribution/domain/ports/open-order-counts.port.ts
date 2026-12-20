import type { TenantScope } from '@cod/shared';

/** The business's open orders (D4402) as the summary counts them; another business's are never counted. */
export interface OpenOrderCounts {
  /** Open orders each of `administratorIds` holds; an id holding none counts 0. */
  openCountsByAssignee(scope: TenantScope, administratorIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  unassignedOpenCount(scope: TenantScope): Promise<number>;
  /** Open orders reclaim gave up on (D4415). */
  flaggedOpenCount(scope: TenantScope): Promise<number>;
}
