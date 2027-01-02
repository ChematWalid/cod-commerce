import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplicationContext } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import { sqlOf } from './order-mechanics-kit';

/** One seeded `cod_order` row: its public id and its Vendure order id. */
export interface SeededOrder {
  readonly id: string;
  readonly orderId: string;
}

/** What a seed may set beyond the defaults. */
export interface OrderSeed {
  readonly status?: string;
  readonly cancelReasonId?: string;
  readonly phone?: string;
  readonly name?: string;
  readonly total?: number;
  /** ISO instant of `createdAt` and `statusSince`. */
  readonly at?: string;
  readonly communeOns?: number;
  readonly deliveryType?: string;
}

/** Every store id of `businesses`: a caller who reaches all of them. */
export const storesOf = (...businesses: readonly BusinessFixture[]): string[] =>
  businesses.flatMap((business) => business.stores.map((store) => store.id));

/** The `cod_order` rows, items and counters the projector and reader tests read, seeded as raw rows. */
export function projectionKit(app: INestApplicationContext, firstId: number) {
  const sql = sqlOf(app);
  let next = firstId;

  /** A `cod_order` row in `store` with one line, counted in its status; ids and order ids are unique per seed. */
  const seedOrder = async (
    business: BusinessFixture,
    store: StoreFixture,
    seed: OrderSeed = {},
  ): Promise<SeededOrder> => {
    next += 1;
    const id = String(next);
    const status = seed.status ?? 'Pending';
    await sql(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "status", "wilayaCode", "communeOns",
         "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal", "hasDiscount",
         "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince", "searchText",
         "quoteHash", "buyerOrdersBefore", "appliedOffers", "deviceId", "cancelReasonId")
       VALUES ($1, $2, $3, $6, $4, '16', $7, $8, $9, $10, 2, $11, 0, false, '{}',
         'storefront', 'storefront', '{}', $12, $12, $12, 'buyer', NULL, 0, '[]',
         '00000000-0000-4000-8000-000000000001', $5)`,
      [
        id,
        business.businessId,
        store.id,
        status,
        seed.cancelReasonId ?? null,
        next,
        seed.communeOns ?? 1601,
        seed.deliveryType ?? 'home',
        seed.phone ?? '+213555000001',
        seed.name ?? 'Buyer',
        seed.total ?? 9100,
        seed.at ?? '2026-01-01Z',
      ],
    );
    await sql(
      `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "productId", "quantity",
         "unitPrice", "totalPrice", "offerIds", "kind")
       VALUES ($1, $2, $3, $4, 7, 3, 2, 4550, 9100, '{}', 'cart')`,
      [String(next + 500_000), business.businessId, store.id, id],
    );
    await bumpCounter(business, store, status);
    return { id, orderId: id };
  };

  const seedOrders = async (business: BusinessFixture, count: number): Promise<string[]> => {
    const ids: string[] = [];
    while (ids.length < count) ids.push((await seedOrder(business, business.stores[0])).id);
    return ids;
  };

  const linkToFirst = (madeId: string, firstId: string): Promise<unknown> =>
    sql('UPDATE cod_order SET "foundParcelOfOrderId" = $2 WHERE "id" = $1', [madeId, firstId]);

  const packInto = (codOrderId: string, variantId: string, quantity: number): Promise<unknown> => {
    next += 1;
    return sql(
      `INSERT INTO cod_order_item_component ("id", "businessId", "storeId", "itemId", "productId", "variantId",
         "quantity", "listPrice", "shareTotal")
       SELECT $2, "businessId", "storeId", id, 4, $3, $4, 100, 100 FROM cod_order_item WHERE "codOrderId" = $1`,
      [codOrderId, String(next), variantId, quantity],
    );
  };

  const bumpCounter = (business: BusinessFixture, store: StoreFixture, status: string): Promise<unknown> =>
    sql(
      `INSERT INTO order_counter ("id", "businessId", "storeId", "status", "count") VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT ("businessId", "storeId", "status") DO UPDATE SET "count" = order_counter."count" + 1`,
      [String(next + 900_000), business.businessId, store.id, status],
    );

  /** The store's count in `status`, 0 when it has no row. */
  const countOf = async (business: BusinessFixture, store: StoreFixture, status: string): Promise<number> => {
    const rows = await sql<{ count: number }>(
      `SELECT "count" FROM order_counter WHERE "businessId" = $1 AND "storeId" = $2 AND "status" = $3`,
      [business.businessId, store.id, status],
    );
    return rows[0]?.count ?? 0;
  };

  /** The `cod_order` row as stored. */
  const rowOf = async (id: string): Promise<Record<string, unknown>> =>
    (await sql<Record<string, unknown>>(`SELECT * FROM cod_order WHERE "id" = $1`, [id]))[0] ?? {};

  /** An admin request scope of `business`, outside any transaction. */
  const scopeOf = async (business: BusinessFixture): Promise<RequestTenantScope> =>
    new RequestTenantScope(
      await app.get(RequestContextService).create({ apiType: 'admin' }),
      toBusinessId(business.businessId),
    );

  /** The Vendure channel id of `store`. */
  const channelOf = async (store: StoreFixture): Promise<number> =>
    (await sql<{ channelId: number }>(`SELECT "channelId" FROM store WHERE "id" = $1`, [store.id]))[0]?.channelId ?? 0;

  return { sql, seedOrder, seedOrders, linkToFirst, packInto, countOf, rowOf, scopeOf, channelOf };
}
