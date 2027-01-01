import type { PackPosition } from '../pack-positions';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

export interface PackOptionsPort {
  of(
    ctx: OperationContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PackPosition[]>>;
}
