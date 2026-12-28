import type { CoreId } from '../../domain/core-id';
import type { PackVariantOptions } from '../../domain/pack-options';
import type { OperationContext } from '../../domain/ports/operation-context';
import type { PackOptionRepositoryPort } from '../../domain/ports/pack-option-repository.port';
import type { StoreScope } from '../../domain/store-scope';

const keyOf = (scope: StoreScope, packProductId: CoreId): string =>
  `${scope.businessId}:${scope.storeId}:${packProductId}`;

export class InMemoryPackOptionRepository implements PackOptionRepositoryPort {
  private readonly rows = new Map<string, readonly PackVariantOptions[]>();

  ofPack(_ctx: OperationContext, scope: StoreScope, packProductId: CoreId): Promise<readonly PackVariantOptions[]> {
    return Promise.resolve(this.rows.get(keyOf(scope, packProductId)) ?? []);
  }

  packsWithOptions(_ctx: OperationContext, scope: StoreScope): Promise<ReadonlySet<string>> {
    const prefix = `${scope.businessId}:${scope.storeId}:`;
    const filled = [...this.rows].filter(([key, options]) => key.startsWith(prefix) && options.length > 0);
    return Promise.resolve(new Set(filled.map(([key]) => key.slice(prefix.length))));
  }

  replace(
    _ctx: OperationContext,
    scope: StoreScope,
    packProductId: CoreId,
    options: readonly PackVariantOptions[],
  ): Promise<void> {
    this.rows.set(keyOf(scope, packProductId), options);
    return Promise.resolve();
  }

  clear(_ctx: OperationContext, scope: StoreScope, packProductId: CoreId): Promise<{ readonly hadOptions: boolean }> {
    const hadOptions = (this.rows.get(keyOf(scope, packProductId)) ?? []).length > 0;
    this.rows.delete(keyOf(scope, packProductId));
    return Promise.resolve({ hadOptions });
  }
}
