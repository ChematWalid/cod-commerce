import type { TenantScope } from '@cod/shared';

/**
 * The business's open orders (D4402) on `storeIds`, as the summary counts them (D4424); another business's are never
 * counted.
 */
export interface OpenOrderCounts {
  /** Open orders each of `administratorIds` holds; an id holding none counts 0. */
  openCountsByAssignee(
    scope: TenantScope,
    administratorIds: readonly string[],
    storeIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
  unassignedOpenCount(scope: TenantScope, storeIds: readonly string[]): Promise<number>;
  /** Open orders reclaim gave up on (D4415). */
  flaggedOpenCount(scope: TenantScope, storeIds: readonly string[]): Promise<number>;
}
