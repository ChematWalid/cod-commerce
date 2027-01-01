import { toBusinessId, toStoreId } from '@cod/shared';
import { PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { TypeOrmCodOrderStore } from '../../infrastructure/cod-order.writer';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 971;
const BUSINESS_A = '7001';
const BUSINESS_B = '7002';
const STORE_A = '8001';
const STORE_B = '8002';
const HASH = 'a'.repeat(64);
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

interface OrderSeed {
  id: string;
  businessId: string;
  storeId: string;
  orderId: number;
  quoteHash: string | null;
  orderNumber?: string | null;
}

/** The read-model tables on a real Postgres: the claim, number and scope constraints the intake relies on (D3409). */
describe('order intake read-model tables', () => {
  const { server } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-order-read-model');

  const sql = (statement: string, parameters: unknown[] = []): Promise<Record<string, unknown>[]> =>
    server.app.get(TransactionalConnection).rawConnection.query(statement, parameters);

  const insertOrder = (seed: OrderSeed): Promise<Record<string, unknown>[]> =>
    sql(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "orderNumber", "status", "wilayaCode",
         "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal",
         "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince",
         "searchText", "quoteHash", "buyerOrdersBefore", "appliedOffers")
       VALUES ($1, $2, $3, $4, $5, 'Pending', '16', 1601, 'home', '+213555000001', 'Buyer', 1, 9100, 500, true,
         '{}', 'storefront', 'storefront', '{}', now(), now(), now(), 'buyer', $6, 0, '[]')`,
      [seed.id, seed.businessId, seed.storeId, seed.orderId, seed.orderNumber ?? null, seed.quoteHash],
    );

  const insertHold = (id: string, businessId: string, storeId: string): Promise<Record<string, unknown>[]> =>
    sql(
      `INSERT INTO intake_hold ("id", "businessId", "storeId", "quoteHash", "deviceId", "reasons", "signals",
         "draft", "answer", "expiresAt", "createdAt")
       VALUES ($1, $2, $3, $4, gen_random_uuid(), '{TURNSTILE_FAILED}', '{}', '{}', '{}', now(), now())`,
      [id, businessId, storeId, HASH],
    );

  const codeOf = async (attempt: Promise<unknown>): Promise<unknown> =>
    attempt.then(
      () => undefined,
      (error: unknown) => (error as { code?: unknown }).code,
    );

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('refuses a second order claiming one quote hash in a business, and allows it in another', async () => {
    // Arrange
    await insertOrder({ id: '1', businessId: BUSINESS_A, storeId: STORE_A, orderId: 1, quoteHash: HASH });

    // Act
    const sameBusiness = await codeOf(
      insertOrder({ id: '2', businessId: BUSINESS_A, storeId: STORE_A, orderId: 2, quoteHash: HASH }),
    );
    const otherBusiness = await codeOf(
      insertOrder({ id: '3', businessId: BUSINESS_B, storeId: STORE_B, orderId: 3, quoteHash: HASH }),
    );

    // Assert
    expect(sameBusiness).toBe(UNIQUE_VIOLATION);
    expect(otherBusiness).toBeUndefined();
  });

  it('allows many orders without a quote hash in one business (dashboard orders, D4108)', async () => {
    // Arrange
    const unclaimed = (id: string): OrderSeed => ({
      id,
      businessId: BUSINESS_A,
      storeId: STORE_A,
      orderId: Number(id),
      quoteHash: null,
    });

    // Act
    const states = [await codeOf(insertOrder(unclaimed('51'))), await codeOf(insertOrder(unclaimed('52')))];

    // Assert
    expect(states).toEqual([undefined, undefined]);
  });

  it('finds no claim for a null quote hash, whatever orders the store holds', async () => {
    // Arrange
    await insertOrder({ id: '53', businessId: BUSINESS_A, storeId: STORE_A, orderId: 53, quoteHash: null });
    const ctx = asOperationContext(RequestContext.empty());

    // Act
    const claim = await server.app
      .get(TypeOrmCodOrderStore)
      .findClaim(ctx, { businessId: toBusinessId(BUSINESS_A), storeId: toStoreId(STORE_A) }, null);

    // Assert
    expect(claim).toBeNull();
  });

  it('refuses a second hold claiming one quote hash in a business, and allows it in another', async () => {
    // Arrange
    await insertHold('11', BUSINESS_A, STORE_A);

    // Act
    const sameBusiness = await codeOf(insertHold('12', BUSINESS_A, STORE_A));
    const otherBusiness = await codeOf(insertHold('13', BUSINESS_B, STORE_B));

    // Assert
    expect(sameBusiness).toBe(UNIQUE_VIOLATION);
    expect(otherBusiness).toBeUndefined();
  });

  it('allows many unnumbered orders but each number once per business', async () => {
    // Arrange
    const order = (id: string, orderNumber: string | null, businessId = BUSINESS_A): OrderSeed => ({
      id,
      businessId,
      storeId: businessId === BUSINESS_A ? STORE_A : STORE_B,
      orderId: Number(id),
      quoteHash: id.padStart(64, '0'),
      orderNumber,
    });
    await insertOrder(order('21', '#00000001'));

    // Act
    const unnumbered = [await codeOf(insertOrder(order('22', null))), await codeOf(insertOrder(order('23', null)))];
    const sameNumber = await codeOf(insertOrder(order('24', '#00000001')));
    const otherBusiness = await codeOf(insertOrder(order('25', '#00000001', BUSINESS_B)));

    // Assert
    expect(unnumbered).toEqual([undefined, undefined]);
    expect(sameNumber).toBe(UNIQUE_VIOLATION);
    expect(otherBusiness).toBeUndefined();
  });

  it("refuses a packed product of another business's line, a second row of a variant, and goes with its line", async () => {
    // Arrange
    await insertOrder({ id: '61', businessId: BUSINESS_A, storeId: STORE_A, orderId: 61, quoteHash: null });
    await sql(
      `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "quantity",
         "unitPrice", "totalPrice", "offerIds")
       VALUES ('62', $1, $2, '61', 5, 1, 5000, 5000, '{}')`,
      [BUSINESS_A, STORE_A],
    );
    const insertComponent = (id: string, businessId: string, storeId: string): Promise<Record<string, unknown>[]> =>
      sql(
        `INSERT INTO cod_order_item_component ("id", "businessId", "storeId", "itemId", "productId", "variantId",
           "quantity", "listPrice", "shareTotal")
         VALUES ($1, $2, $3, '62', 6, 7, 1, 5000, 5000)`,
        [id, businessId, storeId],
      );
    await insertComponent('63', BUSINESS_A, STORE_A);

    // Act
    const foreign = await codeOf(insertComponent('64', BUSINESS_B, STORE_B));
    const twice = await codeOf(insertComponent('65', BUSINESS_A, STORE_A));
    await sql(`DELETE FROM cod_order_item WHERE "id" = '62'`);
    const left = await sql(`SELECT 1 FROM cod_order_item_component WHERE "itemId" = '62'`);

    // Assert
    expect([foreign, twice]).toEqual([FOREIGN_KEY_VIOLATION, UNIQUE_VIOLATION]);
    expect(left).toEqual([]);
  });

  it("refuses an item of another store's order and removes items with their order", async () => {
    // Arrange
    await insertOrder({ id: '31', businessId: BUSINESS_A, storeId: STORE_A, orderId: 31, quoteHash: 'b'.repeat(64) });
    const insertItem = (id: string, storeId: string): Promise<Record<string, unknown>[]> =>
      sql(
        `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "quantity",
           "unitPrice", "totalPrice", "offerIds")
         VALUES ($1, $2, $3, '31', 5, 1, 5000, 5000, '{}')`,
        [id, BUSINESS_A, storeId],
      );
    await insertItem('41', STORE_A);

    // Act
    const foreignStore = await codeOf(insertItem('42', STORE_B));
    await sql(`DELETE FROM cod_order WHERE "id" = '31'`);
    const left = await sql(`SELECT 1 FROM cod_order_item WHERE "codOrderId" = '31'`);

    // Assert
    expect(foreignStore).toBe(FOREIGN_KEY_VIOLATION);
    expect(left).toEqual([]);
  });
});
