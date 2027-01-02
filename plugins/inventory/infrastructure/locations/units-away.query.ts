import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { CountedVariant, UnitsAway } from '../../domain/ports/locations.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { InventoryItemEntity } from '../inventory-item.entity';
import { contextOf } from '../scope-context';

const COUNTED_VARIANTS_AWAY_SQL = `
  SELECT item."variantId"::text AS "variantId", variant.sku
  FROM inventory_item item
  JOIN product_variant variant ON variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
  JOIN stock_level level ON level."productVariantId" = item."variantId"
  LEFT JOIN (
    SELECT "variantId", SUM(quantity) AS units, COALESCE(SUM(quantity) FILTER (WHERE "locationId" = $3), 0) AS there
    FROM inventory_elsewhere WHERE "businessId" = $1 AND "storeId" = $2 GROUP BY "variantId"
  ) placed ON placed."variantId" = item."variantId"
  WHERE item."businessId" = $1 AND item."storeId" = $2
    AND (placed.units > placed.there OR (NOT $4::boolean AND level."stockOnHand" > COALESCE(placed.units, 0)))
  ORDER BY item."variantId"`;

@Injectable()
export class UnitsAwayQuery implements UnitsAway {
  constructor(private readonly connection: TransactionalConnection) {}

  countedVariantsAwayFrom(
    { scope, storeId }: StoreScope,
    { id, holdsRest }: Pick<StockLocation, 'id' | 'holdsRest'>,
  ): Promise<readonly CountedVariant[]> {
    return this.connection
      .getRepository(contextOf(scope), InventoryItemEntity)
      .query<readonly CountedVariant[]>(COUNTED_VARIANTS_AWAY_SQL, [scope.businessId, storeId, id, holdsRest]);
  }
}
