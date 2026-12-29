import type { CoreId } from '../core-id';
import type { PackVariantOptions } from '../pack-options';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

export interface PackOptionRepositoryPort {
  ofPack(ctx: OperationContext, scope: StoreScope, packProductId: CoreId): Promise<readonly PackVariantOptions[]>;

  packsWithOptions(ctx: OperationContext, scope: StoreScope): Promise<ReadonlySet<string>>;

  replace(
    ctx: OperationContext,
    scope: StoreScope,
    packProductId: CoreId,
    options: readonly PackVariantOptions[],
  ): Promise<void>;

  clear(ctx: OperationContext, scope: StoreScope, packProductId: CoreId): Promise<{ readonly hadOptions: boolean }>;
}
