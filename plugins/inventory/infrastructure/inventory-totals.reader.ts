import type { GoodsFacts, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { atCarrierOf, type SentGoods } from '../domain/at-carrier';
import { type InventoryTotals, totalOf } from '../domain/inventory-totals';
import { InventoryItemEntity } from './inventory-item.entity';
import { contextOf } from './scope-context';

interface ShelfGroup {
  readonly unitCost: number | null;
  readonly onShelf: number;
  readonly sellable: number;
  readonly damaged: number;
}

interface OrdersAlike extends Omit<SentGoods, 'deliveredAt' | 'returnedAt' | 'lostAt'> {
  readonly deliveredAt: string | null;
  readonly returnedAt: string | null;
  readonly unitCost: number | null;
  readonly orders: number;
}

interface TotalsRow {
  readonly shelf: readonly ShelfGroup[];
  readonly sent: readonly OrdersAlike[];
}

const IN_STORES = (table: string): string =>
  `${table}."businessId" = $1 AND ($2::bigint[] IS NULL OR ${table}."storeId" = ANY($2::bigint[]))`;

export const MAY_BE_AT_CARRIER = `o."goodsSettledAt" IS NULL AND o."lostAt" IS NULL
  AND o.status NOT IN ('Cancelled', 'Pending', 'Scheduled')
  AND (o."returnedAt" IS NOT NULL OR (o."deliveredAt" IS NULL AND o.status <> 'Delivered'))`;

export const INVENTORY_TOTALS_SQL = `
  WITH shelf AS (
    SELECT item."unitCost",
      SUM(GREATEST(0, level."stockOnHand")) AS "onShelf",
      SUM(GREATEST(0, level."stockOnHand" - level."stockAllocated")) AS sellable,
      SUM(item."damagedQty") AS damaged
    FROM inventory_item item
    JOIN product_variant variant ON variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
      AND variant."deletedAt" IS NULL
    JOIN stock_level level ON level."productVariantId" = item."variantId"
    WHERE ${IN_STORES('item')}
    GROUP BY item."unitCost"
  ), open_order AS (
    SELECT o.id, o."storeId", o.status, o."deliveredAt", o."returnedAt"
    FROM cod_order o
    WHERE ${IN_STORES('o')} AND ${MAY_BE_AT_CARRIER}
    UNION
    SELECT o.id, o."storeId", o.status, o."deliveredAt", o."returnedAt"
    FROM goods_back short
    JOIN cod_order o ON o."businessId" = $1 AND o."storeId" = short."storeId" AND o.id = short."codOrderId"
    WHERE ${IN_STORES('short')} AND short."missingQty" > 0 AND short."reversedAt" IS NULL
      AND o.status <> 'Cancelled' AND o."lostAt" IS NULL AND o."goodsSettledAt" IS NULL
  ), live AS (
    SELECT move."storeId", move."codOrderId", move."variantId", move."isCounted", move."unitCost",
      SUM(move.units) AS units
    FROM open_order o
    JOIN goods_move move ON move."businessId" = $1 AND move."storeId" = o."storeId" AND move."codOrderId" = o.id
      AND move.units > 0
    JOIN fulfillment f ON f.id = move."fulfilmentId" AND f.state <> 'Cancelled'
    GROUP BY move."storeId", move."codOrderId", move."variantId", move."isCounted", move."unitCost"
  ), back AS (
    SELECT goods."storeId", goods."codOrderId", goods."variantId",
      SUM(goods."restockedQty") AS restocked, SUM(goods."damagedQty") AS damaged,
      SUM(goods."writtenOffQty") AS "writtenOff",
      SUM(CASE WHEN heard."parcelId" IS NULL THEN 0 ELSE goods."missingQty" END) AS missing
    FROM open_order o
    JOIN goods_back goods ON goods."businessId" = $1 AND goods."storeId" = o."storeId" AND goods."codOrderId" = o.id
      AND goods."reversedAt" IS NULL
    JOIN return_record heard ON heard."businessId" = goods."businessId" AND heard."storeId" = goods."storeId"
      AND heard."codOrderId" = goods."codOrderId" AND heard.id = goods."returnId"
    GROUP BY goods."storeId", goods."codOrderId", goods."variantId"
  ), goods AS (
    SELECT o.status, o."deliveredAt", o."returnedAt", live."isCounted", live."unitCost", live.units AS "outQty",
      COALESCE(back.restocked, 0) AS "restockedQty",
      COALESCE(back.damaged, 0) AS "damagedQty",
      COALESCE(back."writtenOff", 0) AS "writtenOffQty",
      COALESCE(back.missing, 0) AS "missingInParcelQty"
    FROM live
    JOIN open_order o ON o.id = live."codOrderId"
    LEFT JOIN back ON back."storeId" = live."storeId" AND back."codOrderId" = live."codOrderId"
      AND back."variantId" = live."variantId"
  ), alike AS (
    SELECT status, MAX("deliveredAt") AS "deliveredAt", MAX("returnedAt") AS "returnedAt", "isCounted", "unitCost",
      "outQty", "restockedQty", "damagedQty", "writtenOffQty", "missingInParcelQty", COUNT(*) AS orders
    FROM goods
    GROUP BY status, ("deliveredAt" IS NULL), ("returnedAt" IS NULL), "isCounted", "unitCost",
      "outQty", "restockedQty", "damagedQty", "writtenOffQty", "missingInParcelQty"
  )
  SELECT (SELECT COALESCE(json_agg(shelf), '[]') FROM shelf) AS shelf,
    (SELECT COALESCE(json_agg(alike), '[]') FROM alike) AS sent`;

const dateOf = (at: string | null): Date | null => (at === null ? null : new Date(at));
const factsOf = ({ status, deliveredAt, returnedAt }: OrdersAlike): GoodsFacts => ({
  status,
  deliveredAt: dateOf(deliveredAt),
  returnedAt: dateOf(returnedAt),
  lostAt: null,
});

/** Counted units and their value at buy price, over the stores named or the whole business; callers check `inventory.stock.view` and `inventory.buy-prices` on every store counted. */
@Injectable()
export class InventoryTotalsReader {
  constructor(private readonly connection: TransactionalConnection) {}

  async totalsOf(scope: TenantScope, storeIds?: readonly string[]): Promise<InventoryTotals> {
    const stores = storeIds === undefined ? null : [...storeIds];
    const [row] = await this.connection
      .getRepository(contextOf(scope), InventoryItemEntity)
      .query<readonly TotalsRow[]>(INVENTORY_TOTALS_SQL, [scope.businessId, stores]);
    const { shelf, sent } = row ?? { shelf: [], sent: [] };
    return {
      onShelf: totalOf(shelf.map(({ unitCost, onShelf }) => ({ unitCost, units: onShelf }))),
      sellable: totalOf(shelf.map(({ unitCost, sellable }) => ({ unitCost, units: sellable }))),
      atCarrier: totalOf(
        sent.map((goods) => ({
          unitCost: goods.unitCost,
          units: goods.orders * atCarrierOf({ ...goods, ...factsOf(goods) }),
        })),
      ),
      damaged: totalOf(shelf.map(({ unitCost, damaged }) => ({ unitCost, units: damaged }))),
    };
  }
}
