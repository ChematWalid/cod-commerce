import { randomUUID } from 'node:crypto';
import { TenantTransaction } from '@cod/plugin-tenancy';
import {
  BUSINESS_TIME_ZONE,
  dayOf,
  daysAfter,
  IDEMPOTENCY_KEY_HEADER,
  INVENTORY_ROUTES,
  type Pnl,
  PROFIT_ROUTES as R,
  type ProfitChangesView,
  type ProfitGroup,
  type ProfitHealthView,
  type ReturnKind,
  type StockItemView,
  toBusinessId,
} from '@cod/shared';
import { Channel, RequestContextService, TransactionalConnection } from '@vendure/core';
import type { BusinessFixture, StoreFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, expect } from 'vitest';
import { financeApiKit } from '../../../finance/tests/integration/finance-api-kit';
import { heldOrdersKit } from '../../../finance/tests/integration/held-orders-kit';
import { ProfitPlugin } from '../../profit.plugin';

type Query = Readonly<Record<string, string>>;

export interface PlacedOrder {
  readonly at?: string;
  readonly set?: string;
  readonly unitCost?: number;
  readonly store?: StoreFixture;
}

export interface SoldOrder {
  readonly goods: number;
  readonly units: number;
  readonly unitCost: number;
  readonly set: string;
}

export interface CameBack {
  readonly kind?: ReturnKind;
  readonly exchangeOrderId?: string;
  readonly at: string;
  readonly restocked?: number;
  readonly missing?: number;
  readonly reversedAt?: string;
}

export const TODAY = dayOf(new Date(), BUSINESS_TIME_ZONE);
export const AROUND_NOW = { from: daysAfter(TODAY, -1), to: daysAfter(TODAY, 1) };
export const [GOODS, DELIVERY] = [9_100, 800];
export const DELIVERY_OF_SOLD = 500;
export const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

export const groupIn = ({ groups }: Pnl, key: ProfitGroup) => groups.find((group) => group.key === key);

type FinanceApiKit = ReturnType<typeof financeApiKit>;

export interface ProfitKit extends FinanceApiKit {
  readonly inSnapshot: <T>(statement: string, parameters?: readonly unknown[]) => Promise<T>;
  readonly askReport: (query?: Query) => Promise<StoreRestAnswer>;
  readonly askHealth: (query?: Query) => Promise<StoreRestAnswer>;
  readonly askChanges: (query?: Query) => Promise<StoreRestAnswer>;
  readonly report: (query?: Query) => Promise<Pnl>;
  readonly health: (query?: Query) => Promise<ProfitHealthView>;
  readonly changes: (query?: Query) => Promise<ProfitChangesView>;
  readonly placed: (business: BusinessFixture, order?: PlacedOrder) => Promise<string>;
  readonly sold: (order: SoldOrder) => Promise<string>;
  readonly sentOf: (orderId: string, variantId: string, units: number, unitCost: number) => Promise<unknown>;
  readonly cameBack: (orderId: string, back: CameBack) => Promise<void>;
  readonly packedIn: (orderId: string, boxPrice: number | null) => Promise<void>;
  readonly madeProduct: (title: string) => Promise<string>;
  readonly counted: (variantId: string, price?: number) => Promise<string>;
  readonly editPrice: (itemId: string, price: number) => Promise<void>;
  readonly firstVariant: () => Promise<string>;
  readonly stolen: (title: string, units: number, price?: number) => Promise<string>;
  readonly keyed: (path: string, body: object) => Promise<{ readonly status: number; readonly text: string }>;
}

export function profitKit(snowflakeWorkerId: number): ProfitKit {
  const kit = financeApiKit(snowflakeWorkerId, [ProfitPlugin]);
  const orders = heldOrdersKit(kit, snowflakeWorkerId * 1_000);
  beforeAll(async () => {
    for (const business of [kit.b(), kit.a()]) {
      await kit.store().asOwner(business);
      const told = await kit.tellFixedCosts(true);
      expect(told.status, told.text).toBe(200);
    }
    await madeProduct('Sold by every order');
  });

  const madeProduct = async (title: string): Promise<string> => {
    const made = await kit.store().rest('POST', '/catalog/products', { title, status: 'active', price: 2_500 });
    expect(made.status, made.text).toBe(201);
    return (made.body as { product: { variants: [{ id: string }] } }).product.variants[0].id;
  };
  const asked = (route: string, query: Query): Promise<StoreRestAnswer> =>
    kit.store().rest('GET', `${route}?${new URLSearchParams(query).toString()}`);
  const askReport = (query: Query = DECEMBER) => asked(R.report, query);
  const askHealth = (query: Query = DECEMBER) => asked(R.health, query);
  const askChanges = (query: Query = DECEMBER) => asked(R.changes, query);
  const report = async (query?: Query): Promise<Pnl> => {
    const answer = await askReport(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as Pnl;
  };
  const health = async (query?: Query): Promise<ProfitHealthView> => {
    const answer = await askHealth(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as ProfitHealthView;
  };

  const leftAt = async (orderId: string, unitCost: number): Promise<void> => {
    await kit.sql(
      'UPDATE cod_order_item SET "variantId" = (SELECT MIN(id) FROM product_variant) WHERE "codOrderId" = $1',
      [orderId],
    );
    await kit.sql(
      `INSERT INTO goods_out (id, "businessId", "storeId", "codOrderId", "variantId", "outQty", "isCounted", "unitCost")
         SELECT id, "businessId", "storeId", "codOrderId", "variantId", quantity, false, $2::int
         FROM cod_order_item WHERE "codOrderId" = $1`,
      [orderId, unitCost],
    );
  };
  const placed = async (business: BusinessFixture, { at, set, unitCost, store }: PlacedOrder = {}): Promise<string> => {
    const seed = { total: GOODS + DELIVERY, at: at ?? '2026-12-10T10:00:00Z' };
    const id = await orders.placed(business, seed, store);
    if (set !== undefined) await kit.sql(`UPDATE cod_order SET ${set} WHERE id = $1`, [id]);
    if (unitCost !== undefined) await leftAt(id, unitCost);
    return id;
  };

  const sentOf = (orderId: string, variantId: string, units: number, unitCost: number): Promise<unknown> =>
    kit.sql(
      `INSERT INTO goods_out (id, "businessId", "storeId", "codOrderId", "variantId", "outQty", "isCounted", "unitCost")
         SELECT $5, "businessId", "storeId", id, $2, $3, false, $4 FROM cod_order WHERE id = $1`,
      [orderId, variantId, units, unitCost, kit.newId()],
    );
  const sold = async ({ goods, units, unitCost, set }: SoldOrder): Promise<string> => {
    const now = new Date().toISOString();
    const orderId = await orders.placed(kit.a(), { total: goods + DELIVERY_OF_SOLD, at: now });
    const variantId = await firstVariant();
    await kit.sql(
      `UPDATE cod_order_item SET "variantId" = $2, quantity = $3, "unitPrice" = $4, "totalPrice" = $5
         WHERE "codOrderId" = $1`,
      [orderId, variantId, units, goods / units, goods],
    );
    await sentOf(orderId, variantId, units, unitCost);
    await kit.sql(`UPDATE cod_order SET "confirmedAt" = $2, "dispatchedAt" = $2, ${set} WHERE id = $1`, [orderId, now]);
    return orderId;
  };

  const cameBack = async (
    orderId: string,
    { kind = 'after-delivery', exchangeOrderId, at, restocked = 0, missing = 0, reversedAt }: CameBack,
  ): Promise<void> => {
    const state = reversedAt === undefined ? 'processed' : 'reversed';
    await kit.sql(
      `INSERT INTO return_record (id, "businessId", "storeId", "codOrderId", kind, state, "openedAt", "createdAt",
           "processedAt", "processedById", "exchangeOrderId")
         SELECT id, "businessId", "storeId", id, $4, $2::text, $3::timestamptz,
           $3::timestamptz, $3::timestamptz, 1, $5::bigint FROM cod_order WHERE id = $1`,
      [orderId, state, at, kind, exchangeOrderId ?? null],
    );
    await kit.sql(
      `INSERT INTO return_record_item (id, "businessId", "storeId", "returnId", "itemId", "variantId", quantity)
         SELECT id, "businessId", "storeId", "codOrderId", id, "variantId", $2::int
         FROM cod_order_item WHERE "codOrderId" = $1`,
      [orderId, restocked + missing],
    );
    await kit.sql(
      `INSERT INTO return_record_line (id, "businessId", "storeId", "returnId", "variantId", "restockQty",
           "damagedQty", "missingQty")
         SELECT id, "businessId", "storeId", "codOrderId", "variantId", $2::int, 0, $3::int
         FROM cod_order_item WHERE "codOrderId" = $1`,
      [orderId, restocked, missing],
    );
    await kit.sql(
      `INSERT INTO goods_back (id, "businessId", "storeId", "codOrderId", "variantId", "returnId", "restockedQty",
           "missingQty", "missingSince", "reversedAt")
         SELECT id, "businessId", "storeId", "codOrderId", "variantId", "codOrderId", $2::int, $3::int,
           $4::timestamptz, $5::timestamptz
         FROM cod_order_item WHERE "codOrderId" = $1`,
      [orderId, restocked, missing, at, reversedAt ?? null],
    );
  };

  const packedIn = async (orderId: string, boxPrice: number | null): Promise<void> => {
    const boxId = kit.newId();
    await kit.sql(
      `INSERT INTO packaging (id, "businessId", "storeId", name)
         SELECT $2, "businessId", "storeId", 'Box' FROM cod_order WHERE id = $1`,
      [orderId, boxId],
    );
    await kit.sql(
      `INSERT INTO packaging_use (id, "businessId", "storeId", "codOrderId", "packagingId", "isWanted", "unitCost")
         SELECT $2, "businessId", "storeId", id, $2, true, $3::int FROM cod_order WHERE id = $1`,
      [orderId, boxId, boxPrice],
    );
  };

  const keyed: ProfitKit['keyed'] = async (path, body) => {
    const headers = { 'Content-Type': 'application/json', [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    const answer = await kit.store().restRaw('POST', path, new TextEncoder().encode(JSON.stringify(body)), headers);
    return { status: answer.status, text: new TextDecoder().decode(answer.bytes) };
  };
  const stock = async (path: string, body: object): Promise<unknown> => {
    const { status, text } = await keyed(path, body);
    expect(status, text).toBe(200);
    return JSON.parse(text);
  };
  const counted = async (variantId: string, price?: number): Promise<string> => {
    const row = { variantId, quantity: 9, ...(price === undefined ? {} : { price }) };
    const { items } = (await stock(INVENTORY_ROUTES.batch, { inventories: [row] })) as { items: [StockItemView] };
    return items[0].id;
  };
  const editPrice = async (itemId: string, price: number): Promise<void> => {
    const answer = await kit.store().rest('PATCH', INVENTORY_ROUTES.one.replace(':id', itemId), { price });
    expect(answer.status, answer.text).toBe(200);
  };
  const firstVariant = async (): Promise<string> => {
    const [first] = await kit.sql<{ id: string }>('SELECT MIN(id)::text AS id FROM product_variant');
    if (first === undefined) throw new Error('no product was made');
    return first.id;
  };
  const stolen = async (title: string, units: number, price?: number): Promise<string> => {
    const variantId = await madeProduct(title);
    const itemId = await counted(variantId, price);
    await stock(INVENTORY_ROUTES.adjust.replace(':id', itemId), { delta: -units, reason: 'theft_or_loss' });
    return variantId;
  };

  const changes = async (query?: Query): Promise<ProfitChangesView> => {
    const answer = await askChanges(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as ProfitChangesView;
  };

  const inSnapshot = async <T>(statement: string, parameters: readonly unknown[] = []): Promise<T> => {
    const ctx = await kit.app().get(RequestContextService).create({ apiType: 'admin' });
    const connection = kit.app().get(TransactionalConnection);
    return kit
      .app()
      .get(TenantTransaction)
      .snapshot(ctx, { businessId: toBusinessId(kit.a().businessId) }, (tx) =>
        connection.getRepository(tx, Channel).query<T>(statement, [...parameters]),
      );
  };

  const reads = { inSnapshot, askReport, askHealth, askChanges, report, health, changes };
  const orderRows = { placed, sold, sentOf, cameBack, packedIn };
  return { ...kit, ...reads, ...orderRows, madeProduct, counted, editPrice, firstVariant, stolen, keyed };
}
