import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { type CoreId, toCoreId } from '../domain/core-id';
import type { PackOptionPosition, PackVariantOptions } from '../domain/pack-options';
import type { OperationContext } from '../domain/ports/operation-context';
import type { PackOptionRepositoryPort } from '../domain/ports/pack-option-repository.port';
import type { StoreScope } from '../domain/store-scope';
import { PackOptionEntity } from './pack-option.entity';
import { requestScope } from './request-scope';
import { inStore } from './store-where';

const positionOf = (row: PackOptionEntity): PackOptionPosition => ({
  productId: toCoreId(row.productId),
  quantity: row.quantity,
  variantId: row.variantId === null ? null : toCoreId(row.variantId),
});

@Injectable()
export class TypeOrmPackOptionRepository implements PackOptionRepositoryPort {
  private readonly rows: TenantRepository<PackOptionEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.rows = repositories.for(PackOptionEntity);
  }

  async ofPack(
    ctx: OperationContext,
    scope: StoreScope,
    packProductId: CoreId,
  ): Promise<readonly PackVariantOptions[]> {
    const rows = await this.rows.find(requestScope(ctx, scope), {
      where: { ...inStore(scope), packProductId },
      order: { packVariantId: 'ASC', position: 'ASC' },
    });
    const positionsOf = new Map<CoreId, PackOptionPosition[]>();
    for (const row of rows) {
      const packVariantId = toCoreId(row.packVariantId);
      positionsOf.set(packVariantId, [...(positionsOf.get(packVariantId) ?? []), positionOf(row)]);
    }
    return [...positionsOf].map(([packVariantId, positions]) => ({ packVariantId, positions }));
  }

  async packsWithOptions(ctx: OperationContext, scope: StoreScope): Promise<ReadonlySet<string>> {
    const rows = await tenantQuery(requestScope(ctx, scope), this.rows, 'held')
      .select('held.packProductId', 'packProductId')
      .distinct(true)
      .andWhere('held.storeId = :storeId', { storeId: scope.storeId })
      .getRawMany<{ packProductId: number }>();
    return new Set(rows.map((row) => String(row.packProductId)));
  }

  async replace(
    ctx: OperationContext,
    scope: StoreScope,
    packProductId: CoreId,
    options: readonly PackVariantOptions[],
  ): Promise<void> {
    await this.clear(ctx, scope, packProductId);
    for (const { packVariantId, positions } of options) {
      for (const [position, held] of positions.entries()) {
        const row = { ...inStore(scope), packProductId, packVariantId, position, ...held };
        await this.rows.insert(requestScope(ctx, scope), row);
      }
    }
  }

  async clear(
    ctx: OperationContext,
    scope: StoreScope,
    packProductId: CoreId,
  ): Promise<{ readonly hadOptions: boolean }> {
    const deleted = await this.rows.delete(requestScope(ctx, scope), { ...inStore(scope), packProductId });
    return { hadOptions: deleted > 0 };
  }
}
