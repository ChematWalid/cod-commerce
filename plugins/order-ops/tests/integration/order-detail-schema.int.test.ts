import { type CodOrderEditFields, type CodOrderNewItem, CodOrderProjector } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type BusinessFixture, type StoreFixture } from '@cod/testing';
import { toBusinessId } from '@cod/shared';
import { OrderService, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { accepted, aQuotedDraft, sql, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { TypeOrmManualDiscounts } from '../../infrastructure/discounts/manual-discount.repository';
import { orderProcessKit, orderProcessSuite, type PlacedOrder } from './order-process-kit';

const suite = orderProcessSuite(955, 'test-order-detail-schema');
const kit = orderProcessKit(suite);
const NEW_PHONE = '+213555999001';
/** Raw-row ids far above the suite's snowflakes' low range, unique per insert. */
let nextId = 9_100_000_000;
const anId = (): string => String((nextId += 1));

class RolledBack extends Error {}

/** The error a statement failed with, or null; settled at once so no rejection is left unhandled. */
const refusalOf = (statement: Promise<unknown>): Promise<string | null> =>
  statement.then(
    () => null,
    (error: unknown) => String(error),
  );

const a = (): BusinessFixture => suite.fixtures.a;
const b = (): BusinessFixture => suite.fixtures.b;
const variants = new Map<string, string>();
const projector = (): CodOrderProjector => suite.app.get(CodOrderProjector);

/** A scope of `business` on `store`'s channel, outside any transaction. */
const scopeOf = async (business: BusinessFixture, store: StoreFixture): Promise<RequestTenantScope> =>
  new RequestTenantScope(await storeContext(suite.app, store, 'admin'), toBusinessId(business.businessId));

const place = (store: StoreFixture, quantity = 1): Promise<PlacedOrder> =>
  kit.place(store, variants.get(store.id) ?? '', quantity);

const aDiscount = (business: BusinessFixture, storeId: string, codOrderId: string, amount = 300) =>
  sql(
    suite.app,
    `INSERT INTO order_manual_discount ("id", "businessId", "storeId", "codOrderId", "amount", "note", "actorId")
     VALUES ($1, $2, $3, $4, $5, 'goodwill', 1)`,
    [anId(), business.businessId, storeId, codOrderId, amount],
  );

const aField = (business: BusinessFixture, key: string) =>
  sql(
    suite.app,
    `INSERT INTO order_custom_field ("id", "businessId", "key", "label", "kind")
     VALUES ($1, $2, $3, '{"ar":"ح","en":"Size"}', 'text')`,
    [anId(), business.businessId, key],
  );

const itemsOf = (codOrderId: string) =>
  sql<Record<string, unknown>>(
    suite.app,
    `SELECT "variantId", "quantity", "unitPrice", "totalPrice", "kind", "giftOfferId" FROM cod_order_item
     WHERE "codOrderId" = $1 ORDER BY "kind", "id"`,
    [codOrderId],
  );

const countersOf = (store: StoreFixture) =>
  sql(suite.app, 'SELECT "status", "count" FROM order_counter WHERE "storeId" = $1 ORDER BY "status"', [store.id]);

let lastLineId = 8_900_000_000_000_000_000n;
const aLineId = (): string => String((lastLineId += 1n));

/** An edit of the seeded order: two cart units and a gift line of the same variant (D4310 lines stay distinct). */
function anEdit(variantId: string): { fields: CodOrderEditFields; items: CodOrderNewItem[] } {
  const line = { variantId, productId: null, offerIds: [], originalUnitPrice: 2_500, addonOfferId: null };
  const items: CodOrderNewItem[] = [
    {
      ...line,
      id: aLineId(),
      quantity: 2,
      unitPrice: 2_500,
      totalPrice: 5_000,
      kind: 'cart',
      giftOfferId: null,
      parentVariantId: null,
    },
    {
      ...line,
      id: aLineId(),
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0,
      kind: 'gift',
      giftOfferId: '41',
      parentVariantId: null,
    },
  ];
  const fields: CodOrderEditFields = {
    total: 5_200,
    discountTotal: 300,
    hasDiscount: true,
    offerIds: ['41'],
    appliedOffers: [{ offerId: '41', amount: 200 }],
    buyerOrdersBefore: 3,
    wilayaCode: '09',
    communeOns: 901,
    deliveryType: 'stopdesk',
    phoneE164: '+213555123456',
    customerName: 'Amina Edited',
    address: null,
    buyerNote: 'call first',
    shippingPriceSource: 'manual',
  };
  return { fields, items };
}

describe('order detail schema (P4.S3 Task 3, D4303, D4307, D4310)', () => {
  beforeAll(async () => {
    for (const store of [...a().stores, ...b().stores]) {
      variants.set(
        store.id,
        await aTrackedVariant(suite.app, store, `Detail ${store.id}`, { listPrice: 2_500, stockOnHand: 50 }),
      );
    }
  });

  it("gives a placed order an empty custom field map, no shipping source, and a derived shipping equal to Vendure's", async () => {
    // Arrange
    const store = a().stores[0];
    const order = await place(store, 2);

    // Act
    const [row] = await sql<{ customFieldValues: unknown; shippingPriceSource: unknown; shipping: number }>(
      suite.app,
      `SELECT o."customFieldValues", o."shippingPriceSource",
              o."total" + o."discountTotal" - (SELECT sum(i."totalPrice") FROM cod_order_item i
                                               WHERE i."codOrderId" = o."id")::int AS shipping
       FROM cod_order o WHERE o."id" = $1`,
      [order.codOrderId],
    );
    const vendure = await orderOf(suite.app, await storeContext(suite.app, store, 'admin'), order.orderId);

    // Assert
    expect(row).toEqual({ customFieldValues: {}, shippingPriceSource: null, shipping: vendure.shippingWithTax });
  });

  it("reads an order's manual discounts by its own store and business only (#579)", async () => {
    // Arrange
    const [store, other] = a().stores;
    const order = await place(store);
    await aDiscount(a(), store.id, order.codOrderId);
    const discounts = suite.app.get(TypeOrmManualDiscounts);
    const key = { id: order.codOrderId, storeId: store.id };
    const scope = await scopeOf(a(), store);

    // Act
    const own = [await discounts.totalOf(scope, key), (await discounts.listOf(scope, key)).length];
    const otherKey = { ...key, storeId: other.id };
    const elsewhere = [await discounts.totalOf(scope, otherKey), (await discounts.listOf(scope, otherKey)).length];
    const foreign = await discounts.totalOf(await scopeOf(b(), b().stores[0]), key);

    // Assert
    expect({ own, elsewhere, foreign }).toEqual({ own: [300, 1], elsewhere: [0, 0], foreign: 0 });
  });

  it("deletes an order's manual discounts with it, and refuses one hung off another store's order", async () => {
    // Arrange
    const [store, other] = a().stores;
    const order = await place(store);
    await aDiscount(a(), store.id, order.codOrderId);

    // Act
    const crossStore = await refusalOf(aDiscount(a(), other.id, order.codOrderId));
    await sql(suite.app, 'DELETE FROM cod_order WHERE "id" = $1', [order.codOrderId]);

    // Assert
    expect(crossStore).toMatch(/foreign key/);
    const left = await sql(suite.app, 'SELECT 1 FROM order_manual_discount WHERE "codOrderId" = $1', [
      order.codOrderId,
    ]);
    expect(left).toEqual([]);
  });

  it('refuses a manual discount of zero', async () => {
    // Arrange
    const store = a().stores[0];
    const order = await place(store);

    // Act
    const zero = await refusalOf(aDiscount(a(), store.id, order.codOrderId, 0));

    // Assert
    expect(zero).toMatch(/CHK_order_manual_discount_amount/);
  });

  it('keeps a custom field key unique per business, not across businesses', async () => {
    // Arrange
    await aField(a(), 'size');

    // Act
    const again = await refusalOf(aField(a(), 'size'));
    const otherBusiness = await refusalOf(aField(b(), 'size'));

    // Assert
    expect(again).toMatch(/duplicate key/);
    expect(otherBusiness).toBeNull();
  });

  it("rewrites the order and replaces its lines in the caller's transaction, moving no count", async () => {
    // Arrange
    const store = a().stores[0];
    const order = await place(store);
    const { fields, items } = anEdit(variants.get(store.id) ?? '');
    const counters = await countersOf(store);
    const before = await kit.rowOf(order.codOrderId);
    const scope = await scopeOf(a(), store);

    // Act
    const rolledBack = suite.app.get(TransactionalConnection).withTransaction(scope.ctx, async (ctx) => {
      await projector().applyEdit(new RequestTenantScope(ctx, scope.businessId), order.codOrderId, fields, items);
      throw new RolledBack();
    });
    await expect(rolledBack).rejects.toBeInstanceOf(RolledBack);
    const unchanged = await kit.rowOf(order.codOrderId);
    const applied = await projector().applyEdit(scope, order.codOrderId, fields, items);

    // Assert
    expect(unchanged).toEqual(before);
    expect(applied).toBe(true);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({
      total: 5_200,
      discountTotal: 300,
      itemCount: 3,
      offerIds: ['41'],
      appliedOffers: [{ offerId: '41', amount: 200 }],
      shippingPriceSource: 'manual',
      customerName: 'Amina Edited',
      deliveryType: 'stopdesk',
      searchText: expect.stringContaining(`${String(before['orderNumber'])} amina edited +213555123456`) as unknown,
    });
    expect(await itemsOf(order.codOrderId)).toEqual([
      expect.objectContaining({ kind: 'cart', quantity: 2, totalPrice: 5_000, giftOfferId: null }),
      expect.objectContaining({ kind: 'gift', quantity: 1, totalPrice: 0, giftOfferId: '41' }),
    ]);
    expect(await countersOf(store)).toEqual(counters);
  });

  it("edits and relinks nothing of another business's order", async () => {
    // Arrange
    const store = a().stores[0];
    const order = await place(store);
    const before = await kit.rowOf(order.codOrderId);
    const intruder = await scopeOf(b(), b().stores[0]);

    // Act
    const edited = await projector().applyEdit(intruder, order.codOrderId, anEdit('1').fields, anEdit('1').items);
    const relinked = await projector().relinkGuest(intruder, order.codOrderId, NEW_PHONE);

    // Assert
    expect([edited, relinked]).toEqual([false, false]);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
  });

  it("moves the order to the guest of the new phone, and to the business's existing guest of a phone", async () => {
    // Arrange
    const [store, other] = a().stores;
    const order = await place(store);
    const variant = variants.get(other.id) ?? '';
    const { draft } = await aQuotedDraft(suite.app, a(), other, { variantId: variant, phone: '0555777001' });
    const elsewhere = accepted(await submit(suite.app, other.id, draft)).id;
    const scope = await scopeOf(a(), store);
    const customerOf = async (orderId: string, at: StoreFixture) =>
      (await suite.app.get(OrderService).findOne(await storeContext(suite.app, at, 'admin'), orderId, ['customer']))
        ?.customer;

    // Act
    await projector().relinkGuest(scope, order.codOrderId, NEW_PHONE);
    const fresh = await customerOf(order.orderId, store);
    await projector().relinkGuest(scope, order.codOrderId, '+213555777001');
    const shared = await customerOf(order.orderId, store);

    // Assert
    expect(fresh?.phoneNumber).toBe(NEW_PHONE);
    const [source] = await sql<{ orderId: number }>(suite.app, 'SELECT "orderId" FROM cod_order WHERE id = $1', [
      elsewhere,
    ]);
    expect(shared?.id).toBe((await customerOf(String(source?.orderId), other))?.id);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({
      phoneE164: '+213555777001',
      searchText: expect.stringContaining('+213555777001') as unknown,
    });
  });
});
