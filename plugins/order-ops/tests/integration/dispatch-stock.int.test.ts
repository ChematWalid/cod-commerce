import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { aTrackedVariant, aVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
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

  it('never refuses a variant whose stock is not counted', async () => {
    // Arrange
    const order = await confirmedOf(await aVariant(suite.app, store(), 'Made to order', 900), 2);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(opening).toMatchObject({ kind: 'opened' });
  });
});
