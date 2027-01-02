import type { UnitsInTheWay } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/** What the catalog asks of the stock when a variant goes or comes; inventory registers it on bootstrap. */
export interface StockGuard {
  /** The units of each variant that has some, its stock locked until the transaction of `ctx` ends. */
  unitsInTheWay(
    ctx: OperationContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>>;
  /** Tells that these variants took new options and kept their stock. */
  /** The same units, read without a lock and without telling that a removal was blocked. */
  unitsOf(
    ctx: OperationContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>>;
  keptUnderNewOptions(ctx: OperationContext, scope: StoreScope, variantIds: readonly string[]): void;
  /** Starts counting new variants at 0. */
  countNew(ctx: OperationContext, scope: StoreScope, variantIds: readonly string[]): Promise<void>;
}

export interface StockGuardRegistrar {
  register(guard: StockGuard): void;
}

export interface StockGuardSource {
  current(): StockGuard | undefined;
}
