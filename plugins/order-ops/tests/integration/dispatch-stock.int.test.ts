import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { ItemsAlreadyFulfilledError, OrderService, ProductVariantService } from '@vendure/core';
import gql from 'graphql-tag';
import { describe, expect, it, vi } from 'vitest';
import { untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { aTrackedVariant, aVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';

const suite = orderActionsSuite(998, 'test-dispatch-stock', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

const SHORT = { kind: 'refused', reason: 'stockShort' };

describe('dispatching an order that holds fewer units than it sells (#635)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  const confirmedOf = async (variantId: string, quantity: number) => {
    const order = { ...(await orderProcessKit(suite).place(store(), variantId, quantity)), storeId: store().id };
    await kit.move(store(), order.orderId, 'Confirmed');
    return order;
  };

  type TokenLine = Parameters<typeof kit.placeToken>[1]['lines'][number];

  const confirmedOrderOf = async (lines: readonly TokenLine[], phone: string) => {
    const token = {
      total: lines.reduce((sum, { quantity, unitPrice }) => sum + quantity * unitPrice, 500),
      shipping: 500,
      lines: [...lines],
      addons: [],
      discounts: [],
      applied: [],
      historyPriced: true,
      delivery: 'resolved' as const,
    };
    const order = { ...(await kit.placeToken(store(), token, phone)), storeId: store().id };
    await kit.move(store(), order.orderId, 'Confirmed');
    return order;
  };
  const lineOf = (variantId: string): TokenLine => ({
    variantId,
    quantity: 1,
    unitPrice: 900,
    originalPrice: 900,
    offerIds: [],
  });

  const orderOfOneUnitOf = (variantIds: readonly string[], phone: string) =>
    confirmedOrderOf(variantIds.map(lineOf), phone);

  const boughtAndGiftedUnitOf = (variantId: string, phone: string) => {
    const line = lineOf(variantId);
    const giftLine = { ...line, unitPrice: 0, offerIds: ['635'], giftOfferId: '635' };
    return confirmedOrderOf([line, giftLine], phone);
  };

  const recount = (variantId: string, onHand: number) =>
    kit.http().sql('UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [variantId, onHand]);

  /**
   * `capped` asked for 2 units and was dispatched, `rival` holds 1, then a recount found the shelf empty: undispatched,
   * `capped` brings its 2 units back but may hold only the one `rival` does not.
   */
  const cappedBesideRival = async (name: string) => {
    const variantId = await aTrackedVariant(suite.app, store(), name, { listPrice: 900, stockOnHand: 3 });
    const capped = await confirmedOf(variantId, 2);
    const fulfilmentId = await dispatch.opened(a(), capped);
    await dispatch.ship(a(), { ...capped, fulfilmentId });
    const rival = await confirmedOf(variantId, 1);
    await recount(variantId, 0);
    await dispatch.undispatch(a(), { ...capped, fulfilmentId, actor: { actorKind: 'staff' } });
    return { variantId, capped, rival };
  };

  it("refuses to sell the units another order holds, and leaves them for that order's dispatch", async () => {
    // Arrange
    const { variantId, capped, rival } = await cappedBesideRival('Capped shawl');
    const held = await dispatch.allocatedUnits(capped.orderId);
    const before = { stock: await kit.stockOf(variantId), moves: await dispatch.movementsOf(capped.orderId) };

    // Act
    const refused = await dispatch.open(a(), capped);
    const after = { stock: await kit.stockOf(variantId), moves: await dispatch.movementsOf(capped.orderId) };
    const served = await dispatch.open(a(), rival);

    // Assert
    expect(held).toBe(1);
    expect(refused).toEqual(SHORT);
    expect(after).toEqual(before);
    expect(served).toMatchObject({ kind: 'opened' });
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 1, allocated: 1 });
  });

  it('serves only the order that holds its units when both are dispatched at once', async () => {
    // Arrange
    const { variantId, capped, rival } = await cappedBesideRival('Contested shawl');

    // Act
    const openings = await Promise.all([dispatch.open(a(), capped), dispatch.open(a(), rival)]);

    // Assert
    expect(openings).toMatchObject([SHORT, { kind: 'opened' }]);
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 1, allocated: 1 });
  });

  it('holds the missing units first once the shelf has them again', async () => {
    // Arrange
    const { variantId, capped, rival } = await cappedBesideRival('Refilled shawl');
    await recount(variantId, 3);

    // Act
    const openings = [await dispatch.open(a(), capped), await dispatch.open(a(), rival)];

    // Assert
    expect(openings).toMatchObject([{ kind: 'opened' }, { kind: 'opened' }]);
    expect(await dispatch.allocatedUnits(capped.orderId)).toBe(0);
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 0, allocated: 0 });
  });

  it('refuses when the shelf covers each line of a variant but not their sum', async () => {
    // Arrange: a bought and a gifted unit of one variant, both held, then a recount that finds one unit.
    const variantId = await aTrackedVariant(suite.app, store(), 'Twice on the order', {
      listPrice: 900,
      stockOnHand: 5,
    });
    const order = await boughtAndGiftedUnitOf(variantId, '0550000635');
    await recount(variantId, 1);
    const before = await kit.stockOf(variantId);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(before).toEqual({ onHand: 1, allocated: 2 });
    expect(opening).toEqual(SHORT);
    expect(await kit.stockOf(variantId)).toEqual(before);
  });

  it('lets a parcel the carrier already has go when the shelf has its units', async () => {
    // Arrange
    const { capped } = await cappedBesideRival('Accepted shawl');

    // Act
    const opening = await dispatch.open(a(), { ...capped, trackingNumber: 'YAL-635' });

    // Assert
    expect(opening).toMatchObject({ kind: 'opened' });
  });

  it("reopens the fulfilment of a parcel at the carrier without using another order's hold (#654)", async () => {
    const { variantId, capped, rival } = await cappedBesideRival('Reopened shawl');

    const opening = await dispatch.open(a(), { ...capped, trackingNumber: 'YAL-654' });

    expect(opening).toMatchObject({ kind: 'opened' });
    expect(await dispatch.allocatedUnits(rival.orderId)).toBe(1);
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 0, allocated: 1 });
  });

  it('opens two lines of one variant for a parcel at the carrier, the shelf going below zero (D6109)', async () => {
    const stock = { listPrice: 900, stockOnHand: 5 };
    const variantId = await aTrackedVariant(suite.app, store(), 'Twice at the carrier', stock);
    const order = await boughtAndGiftedUnitOf(variantId, '0550000654');
    await recount(variantId, 0);

    const opening = await dispatch.open(a(), { ...order, trackingNumber: 'YAL-655' });

    expect(opening).toMatchObject({ kind: 'opened' });
    expect(await kit.stockOf(variantId)).toEqual({ onHand: -2, allocated: 0 });
  });

  it('dispatches below zero only when every short product takes orders when out (D6109)', async () => {
    const stock = { listPrice: 900, stockOnHand: 2 };
    const taking = await aTrackedVariant(suite.app, store(), 'Taken when out', stock);
    const strict = await aTrackedVariant(suite.app, store(), 'Refused when out', stock);
    await kit
      .http()
      .sql(
        'UPDATE product_variant SET "useGlobalOutOfStockThreshold" = false, "outOfStockThreshold" = $2 WHERE id = $1',
        [taking, -1_000_000],
      );
    const alone = await confirmedOf(taking, 2);
    const mixed = await orderOfOneUnitOf([taking, strict], '0550000655');
    await recount(taking, 0);
    await recount(strict, 0);
    const before = { taking: await kit.stockOf(taking), strict: await kit.stockOf(strict) };

    const refused = await dispatch.open(a(), mixed);
    const after = { taking: await kit.stockOf(taking), strict: await kit.stockOf(strict) };
    const opened = await dispatch.open(a(), alone);

    expect(refused).toEqual(SHORT);
    expect(after).toEqual(before);
    expect(opened).toMatchObject({ kind: 'opened' });
    expect(await dispatch.allocatedUnits(mixed.orderId)).toBe(2);
    expect(await kit.stockOf(taking)).toEqual({ onHand: -2, allocated: 1 });
  });

  const shownToOthers = async (variantId: string) => {
    const { adminClient } = suite.environment;
    await adminClient.asSuperAdmin();
    const { productVariants } = await adminClient.query<{ productVariants: { items: unknown[] } }>(
      gql`
        query ListedStock($id: String!) {
          productVariants(options: { filter: { id: { eq: $id } } }) {
            items {
              stockOnHand
              stockAllocated
            }
          }
        }
      `,
      { id: variantId },
    );
    const shopper = await storeContext(suite.app, store());
    const variants = suite.app.get(ProductVariantService);
    const variant = await variants.findOne(shopper, variantId);
    if (variant === undefined) throw new Error(`variant ${variantId} is not on sale`);
    return {
      level: await kit.stockOf(variantId),
      list: productVariants.items,
      storefront: await variants.getDisplayStockLevel(shopper, variant),
    };
  };

  it('leaves no lent unit behind when Vendure refuses the sale', async () => {
    const { variantId, capped } = await cappedBesideRival('Refused shawl');
    const before = { stock: await kit.stockOf(variantId), moves: await dispatch.movementsOf(capped.orderId) };
    const create = vi.spyOn(suite.app.get(OrderService), 'createFulfillment');
    create.mockResolvedValueOnce(new ItemsAlreadyFulfilledError());

    const opening = dispatch.open(a(), { ...capped, trackingNumber: 'YAL-656' });

    await expect(opening).rejects.toThrow('ITEMS_ALREADY_FULFILLED_ERROR');
    create.mockRestore();
    expect({ stock: await kit.stockOf(variantId), moves: await dispatch.movementsOf(capped.orderId) }).toEqual(before);
  });

  it('never shows or gives a lent unit to another buyer (D6109)', async () => {
    const stock = { listPrice: 900, stockOnHand: 3 };
    const variantId = await aTrackedVariant(suite.app, store(), 'Lent shawl', stock);
    const order = await confirmedOf(variantId, 3);
    const fulfilmentId = await dispatch.opened(a(), order);
    await dispatch.ship(a(), { ...order, fulfilmentId });
    await recount(variantId, -2);
    await dispatch.undispatch(a(), { ...order, fulfilmentId, actor: { actorKind: 'staff' } });
    await recount(variantId, 2);
    const shownBefore = await shownToOthers(variantId);
    let shownMeanwhile: unknown;
    let buying: Promise<PromiseSettledResult<unknown>[]> = Promise.resolve([]);
    const orders = suite.app.get(OrderService);
    const create = orders.createFulfillment.bind(orders);
    const selling = vi.spyOn(orders, 'createFulfillment').mockImplementationOnce(async (...sale) => {
      shownMeanwhile = await shownToOthers(variantId);
      buying = Promise.allSettled([orderProcessKit(suite).place(store(), variantId, 1)]);
      await untilOneWaitsOnALock(suite.app, 'stock_level');
      return create(...sale);
    });

    const opening = await dispatch.open(a(), { ...order, trackingNumber: 'YAL-657' });
    const [bought] = await buying;
    selling.mockRestore();

    expect(shownBefore).toMatchObject({ level: { onHand: 2, allocated: 1 }, list: [{ stockOnHand: 2 }] });
    expect(opening).toMatchObject({ kind: 'opened' });
    expect(shownMeanwhile).toEqual(shownBefore);
    expect(bought).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringContaining('placement answered 409') as string },
    });
    expect(await kit.stockOf(variantId)).toEqual({ onHand: -1, allocated: 0 });
  });

  it('never refuses a variant whose stock is not counted, nor changes its level', async () => {
    const variantId = await aVariant(suite.app, store(), 'Made to order', 900);
    const order = await confirmedOf(variantId, 2);
    const levelsOf = () => kit.http().sql('SELECT * FROM stock_level WHERE "productVariantId" = $1', [variantId]);
    const before = await levelsOf();

    const opening = await dispatch.open(a(), order);

    expect(opening).toMatchObject({ kind: 'opened' });
    expect(before).toHaveLength(1);
    expect(await levelsOf()).toEqual(before);
  });
});
