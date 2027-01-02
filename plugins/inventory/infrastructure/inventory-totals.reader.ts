import type { GoodsFacts, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { atCarrierOf, type SentGoods } from '../domain/at-carrier';
import { type InventoryTotals, totalOf } from '../domain/inventory-totals';
import type { GoodsAtCarriers } from '../domain/ports/stock-reads.port';
import { InventoryItemEntity } from './inventory-item.entity';
import { contextOf } from './scope-context';
import { SENT_GOODS_SQL, sentGoodsAlikeSql, inStoresSql } from './sent-goods.sql';
import { COUNTED_VARIANT, ON_SALE, STOCK_LEVEL } from './stock-rules.sql';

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

interface VariantSent extends OrdersAlike {
  readonly variantId: number;
}

interface TotalsRow {
  readonly shelf: readonly ShelfGroup[];
  readonly sent: readonly OrdersAlike[];
}

export const INVENTORY_TOTALS_SQL = `
  WITH shelf AS (
    SELECT item."unitCost",
      SUM(GREATEST(0, level."stockOnHand")) AS "onShelf",
      COALESCE(SUM(GREATEST(0, level."stockOnHand" - level."stockAllocated")) FILTER (WHERE ${ON_SALE}), 0) AS sellable,
      SUM(item."damagedQty") AS damaged
    FROM inventory_item item
    JOIN stock_level level ON ${STOCK_LEVEL}
    JOIN product_variant variant ON ${COUNTED_VARIANT}
    WHERE ${inStoresSql('item')}
    GROUP BY item."unitCost"
  ), ${SENT_GOODS_SQL}, alike AS (${sentGoodsAlikeSql()}
  )
  SELECT (SELECT COALESCE(json_agg(shelf), '[]') FROM shelf) AS shelf,
    (SELECT COALESCE(json_agg(alike), '[]') FROM alike) AS sent`;

const AT_CARRIER_SQL = `
  WITH ${SENT_GOODS_SQL}
  SELECT COALESCE(json_agg(alike), '[]') AS sent FROM (${sentGoodsAlikeSql('"variantId", ')}
  ) alike`;

const dateOf = (at: string | null): Date | null => (at === null ? null : new Date(at));
const factsOf = ({ status, deliveredAt, returnedAt }: OrdersAlike): GoodsFacts => ({
  status,
  deliveredAt: dateOf(deliveredAt),
  returnedAt: dateOf(returnedAt),
  lostAt: null,
});
const unitsAtCarrier = (goods: OrdersAlike): number => goods.orders * atCarrierOf({ ...goods, ...factsOf(goods) });

/** Counted units and their value at buy price, over the stores named or the whole business; callers check `inventory.buy-prices` on every store counted before they show a value. */
@Injectable()
export class InventoryTotalsReader implements GoodsAtCarriers {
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
      atCarrier: totalOf(sent.map((goods) => ({ unitCost: goods.unitCost, units: unitsAtCarrier(goods) }))),
      damaged: totalOf(shelf.map(({ unitCost, damaged }) => ({ unitCost, units: damaged }))),
    };
  }

  async atCarrierOf(scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const [row] = await this.connection
      .getRepository(contextOf(scope), InventoryItemEntity)
      .query<readonly { sent: readonly VariantSent[] }[]>(AT_CARRIER_SQL, [scope.businessId, [...storeIds]]);
    const units = new Map<string, number>();
    for (const goods of row?.sent ?? []) {
      const variantId = String(goods.variantId);
      units.set(variantId, (units.get(variantId) ?? 0) + unitsAtCarrier(goods));
    }
    return units;
  }
}
