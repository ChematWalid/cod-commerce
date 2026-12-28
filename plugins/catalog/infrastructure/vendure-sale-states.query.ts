import { Injectable } from '@nestjs/common';
import { Product, TransactionalConnection } from '@vendure/core';
import { type CoreId, toCoreId } from '../domain/core-id';
import type { OperationContext } from '../domain/ports/operation-context';
import type { SaleStatesPort } from '../domain/ports/sale-states.port';
import type { ProductSaleState } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import { toRequestContext } from './request-scope';
import { saleStateSql } from './sold-out.sql';

interface SaleStateRow {
  readonly productId: string;
  readonly countedFromStock: boolean;
  readonly soldOut: boolean;
  readonly unitsLeft: Readonly<Record<string, number>>;
}

const SALE_STATES_SQL = `
SELECT product."id"::text AS "productId", state.*
FROM "product" product
JOIN "product_channels_channel" listed ON listed."productId" = product."id" AND listed."channelId" = $1
CROSS JOIN LATERAL (${saleStateSql({ productId: 'product."id"', businessId: '$2', storeId: '$3' })}) state
WHERE product."id" = ANY($4::int[])`;

@Injectable()
export class VendureSaleStates implements SaleStatesPort {
  constructor(private readonly connection: TransactionalConnection) {}

  async of(
    operation: OperationContext,
    { businessId, storeId }: StoreScope,
    productIds: readonly CoreId[],
  ): Promise<ReadonlyMap<CoreId, ProductSaleState>> {
    if (productIds.length === 0) return new Map();
    const ctx = toRequestContext(operation);
    const rows = await this.connection
      .getRepository(ctx, Product)
      .query<SaleStateRow[]>(SALE_STATES_SQL, [ctx.channelId, businessId, storeId, [...productIds]]);
    return new Map(
      rows.map(({ productId, countedFromStock, soldOut, unitsLeft }) => [
        toCoreId(productId),
        { countedFromStock, soldOut, unitsLeft: new Map(Object.entries(unitsLeft)) },
      ]),
    );
  }
}
