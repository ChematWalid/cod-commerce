import type { LocationsShortSource } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';

const SHORT_SQL = `
  SELECT count(*)::int AS "count"
  FROM inventory_item item
  JOIN product_variant variant ON variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
  JOIN stock_level level ON level."productVariantId" = item."variantId"
  LEFT JOIN (
    SELECT "businessId", "variantId", SUM(quantity) AS units FROM inventory_elsewhere GROUP BY "businessId", "variantId"
  ) placed ON placed."businessId" = item."businessId" AND placed."variantId" = item."variantId"
  WHERE level."stockOnHand" < placed.units`;

@Injectable()
export class ShortPlacesQuery implements LocationsShortSource {
  constructor(private readonly connection: TransactionalConnection) {}

  async countShort(): Promise<number> {
    const [row] = await this.connection.rawConnection.query<{ count: number }[]>(SHORT_SQL);
    return row?.count ?? 0;
  }
}
