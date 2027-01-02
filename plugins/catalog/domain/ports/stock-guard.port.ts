import type { UnitsInTheWay } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/** What the catalog asks the stock before a variant goes; inventory registers it on bootstrap. */
export interface StockGuard {
  /** The units of each variant that has some, its stock locked until the transaction of `ctx` ends. */
  unitsInTheWay(
    ctx: OperationContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>>;
}

export interface StockGuardRegistrar {
  register(guard: StockGuard): void;
}

export interface StockGuardSource {
  current(): StockGuard | undefined;
}
