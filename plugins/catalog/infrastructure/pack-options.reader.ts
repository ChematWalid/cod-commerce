import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { ProductVariant, ProductVariantPrice, type RequestContext } from '@vendure/core';
import { PACK_PRODUCT_TYPE } from '../domain/constants';
import { type CoreId, parseCoreId } from '../domain/core-id';
import { type PackChoiceRow, type PackPosition, positionsOf } from '../domain/pack-positions';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import { PackOptionEntity } from './pack-option.entity';
import { requestScope } from './request-scope';
import { CatalogStoreContexts } from './store-context';
import { VendureProductFactsQuery } from './vendure-product-facts.query';

const PRODUCT_IS_ON_SALE = `EXISTS (
  SELECT 1 FROM "product" "sold"
  JOIN "product_channels_channel" "listed" ON "listed"."productId" = "sold"."id" AND "listed"."channelId" = :channelId
  WHERE "sold"."id" = "held"."productId" AND "sold"."deletedAt" IS NULL AND "sold"."enabled")`;

const VARIANT_CAN_BE_PACKED = `"variant"."productId" = "held"."productId"
  AND "variant"."deletedAt" IS NULL AND "variant"."enabled"
  AND ("variant"."id" = "held"."variantId"
    OR ("held"."variantId" IS NULL AND "variant"."customFieldsIshidden" IS NOT TRUE))
  AND ${PRODUCT_IS_ON_SALE}`;

const PRICE_IN_STORE = `"price"."variantId" = "variant"."id"
  AND "price"."channelId" = :channelId AND "price"."currencyCode" = :currencyCode`;

const UNITS_NEEDED = `("held"."quantity" + COALESCE((
  SELECT SUM("pinned"."quantity") FROM "catalog_pack_option" "pinned"
  WHERE "pinned"."businessId" = "held"."businessId" AND "pinned"."storeId" = "held"."storeId"
    AND "pinned"."packVariantId" = "held"."packVariantId" AND "pinned"."position" <> "held"."position"
    AND "pinned"."variantId" = "variant"."id"), 0))::int`;

interface OptionRow {
  readonly packVariantId: number;
  readonly position: number;
  readonly productId: number;
  readonly quantity: number;
  readonly isOpen: boolean;
  readonly variantId: number | null;
  readonly unitsNeeded: number;
  readonly listPrice: number | null;
}

const choiceRowOf = (row: OptionRow): PackChoiceRow => ({
  position: row.position,
  productId: String(row.productId),
  quantity: row.quantity,
  isOpen: row.isOpen,
  choice:
    row.variantId === null || row.listPrice === null
      ? null
      : { variantId: String(row.variantId), unitsNeeded: row.unitsNeeded, listPrice: row.listPrice },
});

/** Answers, for each asked variant whose product is a pack, what may be packed in it now; an empty list when nothing can. */
@Injectable()
export class PackOptionsReader {
  private readonly options: TenantRepository<PackOptionEntity>;

  constructor(
    private readonly contexts: CatalogStoreContexts,
    private readonly products: VendureProductFactsQuery,
    repositories: TenantRepositoryFactory,
  ) {
    this.options = repositories.for(PackOptionEntity);
  }

  async of(
    ctx: RequestContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PackPosition[]>> {
    await this.contexts.assertScope(ctx, scope);
    const packVariantIds = await this.packVariantsAmong(ctx, variantIds);
    if (packVariantIds.length === 0) return new Map();
    const rowsByPack = new Map<string, PackChoiceRow[]>(packVariantIds.map((id) => [id, []]));
    for (const row of await this.rowsOf(ctx, scope, packVariantIds)) {
      rowsByPack.get(String(row.packVariantId))?.push(choiceRowOf(row));
    }
    return new Map([...rowsByPack].map(([id, rows]) => [id, positionsOf(rows)]));
  }

  private async packVariantsAmong(ctx: RequestContext, variantIds: readonly string[]): Promise<readonly string[]> {
    const ids: CoreId[] = variantIds.map(parseCoreId).filter((id) => id !== undefined);
    if (ids.length === 0) return [];
    const variants = await this.products.stockVariants(ctx, ids);
    return variants.filter((variant) => variant.productType === PACK_PRODUCT_TYPE).map((variant) => variant.variantId);
  }

  private rowsOf(ctx: RequestContext, scope: StoreScope, packVariantIds: readonly string[]): Promise<OptionRow[]> {
    const { channelId } = ctx;
    const { defaultCurrencyCode: currencyCode } = ctx.channel;
    return tenantQuery(requestScope(asOperationContext(ctx), scope), this.options, 'held')
      .leftJoin(ProductVariant, 'variant', VARIANT_CAN_BE_PACKED, { channelId })
      .leftJoin(ProductVariantPrice, 'price', PRICE_IN_STORE, { channelId, currencyCode })
      .select('held.packVariantId', 'packVariantId')
      .addSelect('held.position', 'position')
      .addSelect('held.productId', 'productId')
      .addSelect('held.quantity', 'quantity')
      .addSelect('"held"."variantId" IS NULL', 'isOpen')
      .addSelect('"variant"."id"', 'variantId')
      .addSelect(UNITS_NEEDED, 'unitsNeeded')
      .addSelect('"price"."price"', 'listPrice')
      .andWhere('held.storeId = :storeId', { storeId: scope.storeId })
      .andWhere('held.packVariantId IN (:...packVariantIds)', { packVariantIds: [...packVariantIds] })
      .orderBy('held.packVariantId')
      .addOrderBy('held.position')
      .addOrderBy('"variant"."id"')
      .getRawMany<OptionRow>();
  }
}
