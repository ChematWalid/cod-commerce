import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import type { LinkedProduct, PackagingLinks, WantedPackaging } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { nameSql } from '../names.sql';
import { contextOf } from '../scope-context';
import { PackagingProductEntity } from './packaging-product.entity';

interface RawLink {
  readonly packagingId: string;
  readonly productId: number;
  readonly name: string | null;
}

const SENT_PRODUCTS_SQL = `
  SELECT variant."productId" FROM goods_move move
  JOIN fulfillment sending ON sending.id = move."fulfilmentId" AND sending.state <> 'Cancelled'
  JOIN product_variant variant ON variant.id = move."variantId"
  WHERE move."businessId" = link."businessId" AND move."storeId" = link."storeId" AND move."codOrderId" = :codOrderId
    AND move.units > 0
  UNION
  SELECT variant."productId" FROM cod_order_item pack
  JOIN cod_order_item_component packed ON packed."businessId" = pack."businessId" AND packed."storeId" = pack."storeId"
    AND packed."itemId" = pack.id
  JOIN goods_move move ON move."businessId" = pack."businessId" AND move."storeId" = pack."storeId"
    AND move."codOrderId" = pack."codOrderId" AND move."variantId" = packed."variantId" AND move.units > 0
  JOIN fulfillment sending ON sending.id = move."fulfilmentId" AND sending.state <> 'Cancelled'
  JOIN product_variant variant ON variant.id = pack."variantId"
  WHERE pack."businessId" = link."businessId" AND pack."storeId" = link."storeId" AND pack."codOrderId" = :codOrderId`;

@Injectable()
export class PackagingLinksRepository implements PackagingLinks {
  private readonly links: TenantRepository<PackagingProductEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.links = repositories.for(PackagingProductEntity);
  }

  async ofStore({ scope, storeId }: StoreScope): Promise<ReadonlyMap<string, readonly LinkedProduct[]>> {
    const rows = await tenantQuery(scope, this.links, 'link')
      .innerJoin('link.product', 'product', 'product.deletedAt IS NULL')
      .andWhere('link.storeId = :storeId', { storeId })
      .select('link.packagingId', 'packagingId')
      .addSelect('link.productId', 'productId')
      .addSelect(nameSql('product_translation', 'link."productId"'), 'name')
      .setParameter('language', contextOf(scope).channel.defaultLanguageCode)
      .orderBy('link.productId', 'ASC')
      .getRawMany<RawLink>();
    const linked = new Map<string, readonly LinkedProduct[]>();
    for (const { packagingId, productId, name } of rows) {
      linked.set(packagingId, [...(linked.get(packagingId) ?? []), { id: String(productId), name: name ?? '' }]);
    }
    return linked;
  }

  forGoodsOf({ scope, storeId }: StoreScope, codOrderId: string): Promise<readonly WantedPackaging[]> {
    return tenantQuery(scope, this.links, 'link')
      .innerJoin('link.packaging', 'packaging', 'packaging.archivedAt IS NULL')
      .andWhere('link.storeId = :storeId', { storeId })
      .andWhere(`link."productId" IN (${SENT_PRODUCTS_SQL})`, { codOrderId })
      .select('packaging.id', 'packagingId')
      .addSelect('packaging.unitPrice', 'unitPrice')
      .groupBy('packaging.id')
      .orderBy('packaging.id', 'ASC')
      .getRawMany<WantedPackaging>();
  }

  async replace({ scope, storeId }: StoreScope, packagingId: string, productIds: readonly string[]): Promise<void> {
    await this.links.delete(scope, { storeId, packagingId });
    const rows = productIds.map((productId) => ({ id: this.ids.next(), storeId, packagingId, productId }));
    if (rows.length > 0) await this.links.insertAll(scope, rows);
  }
}
