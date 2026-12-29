import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { PageWindow, StockFilter, StockRow, StockRows, StockStanding } from '../domain/ports/stock-reads.port';
import { InventoryItemEntity } from './inventory-item.entity';
import { contextOf } from './scope-context';
import { COUNTED_VARIANT, IS_DAMAGED, IS_LOW, IS_OUT } from './stock-rules.sql';

type StoredIds = Record<'variantId' | 'productId', number>;
type RawStockRow = Omit<StockRow, keyof StoredIds> & StoredIds;
type Matching = SelectQueryBuilder<InventoryItemEntity>;

const STATUS_SQL = { low: IS_LOW, out: IS_OUT, damaged: IS_DAMAGED } as const;

const nameSql = (table: string, baseId: string): string =>
  `COALESCE((SELECT named.name FROM ${table} named WHERE named."baseId" = ${baseId}
     ORDER BY (named."languageCode" = :language) DESC, named.id LIMIT 1), '')`;

const isNamedLike = (table: string, baseId: string): string =>
  `EXISTS (SELECT 1 FROM ${table} named WHERE named."baseId" = ${baseId}
     AND strpos(lower(named.name), lower(:search)) > 0)`;

const SEARCH_SQL = `(strpos(lower(variant.sku), lower(:search)) > 0
  OR ${isNamedLike('product_translation', 'variant."productId"')}
  OR ${isNamedLike('product_variant_translation', 'item."variantId"')})`;

@Injectable()
export class StockRowsQuery implements StockRows {
  private readonly items: TenantRepository<InventoryItemEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.items = repositories.for(InventoryItemEntity);
  }

  async productIds(scope: TenantScope, filter: StockFilter, window: PageWindow<string>): Promise<readonly string[]> {
    const rows = await this.productIdsSelect(scope, filter, window).getRawMany<Pick<StoredIds, 'productId'>>();
    const productIds = rows.map(({ productId }) => String(productId));
    return window.before === undefined ? productIds : productIds.reverse();
  }

  productIdsSelect(scope: TenantScope, filter: StockFilter, { after, before, limit }: PageWindow<string>): Matching {
    const [direction, beyond] = before === undefined ? (['DESC', '<'] as const) : (['ASC', '>'] as const);
    const position = after ?? before;
    const matching = this.matching(scope, filter)
      .select('variant.productId', 'productId')
      .groupBy('variant.productId')
      .orderBy('variant.productId', direction)
      .limit(limit);
    if (position === undefined) return matching;
    return matching.andWhere(`variant.productId ${beyond} :position`, { position });
  }

  async ofProducts(
    scope: TenantScope,
    filter: StockFilter,
    productIds: readonly string[],
  ): Promise<readonly StockRow[]> {
    const products = { productIds: [...productIds] };
    const matching = this.matching(scope, filter).andWhere('variant.productId = ANY(:productIds)', products);
    return this.rowsOf(scope, matching);
  }

  ofStore(scope: TenantScope, storeId: string, limit: number): Promise<readonly StockRow[]> {
    return this.rowsOf(scope, this.matching(scope, { storeIds: [storeId] }).limit(limit));
  }

  async standingOf(scope: TenantScope, storeIds: readonly string[]): Promise<StockStanding> {
    const standing = await this.matching(scope, { storeIds })
      .select(`COUNT(*) FILTER (WHERE ${IS_LOW})`, 'lowCount')
      .addSelect(`COUNT(*) FILTER (WHERE ${IS_OUT})`, 'outCount')
      .getRawOne<Record<keyof StockStanding, string>>();
    return { lowCount: Number(standing?.lowCount ?? 0), outCount: Number(standing?.outCount ?? 0) };
  }

  private async rowsOf(scope: TenantScope, matching: Matching): Promise<readonly StockRow[]> {
    const rows = await matching
      .select('item.id', 'id')
      .addSelect('item.storeId', 'storeId')
      .addSelect('item.variantId', 'variantId')
      .addSelect('item.damagedQty', 'damagedQty')
      .addSelect('item.lowQuantity', 'lowQuantity')
      .addSelect('item.unitCost', 'unitCost')
      .addSelect('item.shelfCounts', 'shelfCounts')
      .addSelect('variant.productId', 'productId')
      .addSelect('variant.sku', 'sku')
      .addSelect('level.stockOnHand', 'onHand')
      .addSelect('level.stockAllocated', 'allocated')
      .addSelect(`(${IS_LOW})`, 'isLow')
      .addSelect(`(${IS_OUT})`, 'isOut')
      .addSelect(nameSql('product_translation', 'variant."productId"'), 'title')
      .addSelect(nameSql('product_variant_translation', 'item."variantId"'), 'name')
      .setParameter('language', contextOf(scope).channel.defaultLanguageCode)
      .orderBy('variant.productId', 'DESC')
      .addOrderBy('item.variantId', 'ASC')
      .getRawMany<RawStockRow>();
    return rows.map((row) => ({ ...row, variantId: String(row.variantId), productId: String(row.productId) }));
  }

  private matching(scope: TenantScope, { storeIds, status, variantIds, search }: StockFilter): Matching {
    const matching = tenantQuery(scope, this.items, 'item')
      .innerJoin('product_variant', 'variant', COUNTED_VARIANT)
      .innerJoin('stock_level', 'level', 'level."productVariantId" = item."variantId"')
      .andWhere('item.storeId = ANY(:storeIds)', { storeIds: [...storeIds] });
    if (status !== undefined) matching.andWhere(STATUS_SQL[status]);
    if (variantIds !== undefined)
      matching.andWhere('item.variantId = ANY(:variantIds)', { variantIds: [...variantIds] });
    if (search !== undefined) matching.andWhere(SEARCH_SQL, { search });
    return matching;
  }
}
